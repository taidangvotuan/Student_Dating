import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../../database/prisma.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { AnalyticsQuery } from './admin.schemas.js';
export type AnalyticsRow = Record<string, string | number | null>;
export type AnalyticsReport = { key: string; title: string; rows: AnalyticsRow[] };
// Relationship events carry no shared id (see migration 20261218000100), so a
// pair is two participant events.
const pairs = (condition: Prisma.Sql) =>
  Prisma.sql`round(count(*) FILTER(WHERE ${condition})/2.0)::int`;
const activityKinds = Prisma.sql`('LIKE','FIRST_MATCH','REMATCH','MESSAGE')`;
export async function getAnalytics(query: AnalyticsQuery, db: PrismaClient = prisma) {
  return db.$transaction(
    async (tx) => {
      let from = query.from ?? '1900-01-01',
        to = query.to ?? '2999-12-31';
      if (query.semesterId) {
        const [semester] = await tx.$queryRaw<
          { startsOn: string; endsOn: string }[]
        >`SELECT starts_on::text AS "startsOn",ends_on::text AS "endsOn" FROM student_private.semesters WHERE id=${query.semesterId}::uuid`;
        if (!semester) throw new AppError(404, 'Semester not found.');
        from = from > semester.startsOn ? from : semester.startsOn;
        to = to < semester.endsOn ? to : semester.endsOn;
      }
      const period = (column: Prisma.Sql) =>
        Prisma.sql`${column} >= (${from}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AND ${column} < ((${to}::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`;
      const dims = (a: string) => {
        // Aliases are fixed internal values, never user input.
        const field = (name: string) => Prisma.raw(`${a}.${name}`);
        return Prisma.sql`
          (nullif(${query.faculty ?? null}::text, '') IS NULL OR student_private.faculty_key(${field('faculty')}) = student_private.faculty_key(${query.faculty ?? null}::text))
          AND (nullif(${query.cohort ?? null}::text, '') IS NULL OR student_private.cohort_key(${field('cohort')}) = student_private.cohort_key(${query.cohort ?? null}::text))
          AND (${query.accountStatus ?? null}::text IS NULL OR ${field('account_status')}=${query.accountStatus ?? null})
        `;
      };
      const events = Prisma.sql`WITH e AS (SELECT * FROM student_private.activity_events a WHERE ${period(Prisma.sql`a.occurred_at`)} AND ${dims('a')})`;
      const current = Prisma.sql`WITH population AS (SELECT s.id,s.created_at,p.visibility::text,p.faculty,p.cohort,CASE WHEN c.deactivated_at IS NOT NULL THEN 'NGUNG_SU_DUNG' ELSE s.account_status::text END account_status,coalesce(ps.moderation_hidden,false) moderation_hidden FROM public.students s LEFT JOIN public.profiles p ON p.student_id=s.id LEFT JOIN student_private.account_controls c ON c.student_id=s.id LEFT JOIN student_private.profile_settings ps ON ps.student_id=s.id), selected AS (SELECT * FROM population p WHERE ${dims('p')}), selected_reports AS (SELECT r.* FROM public.reports r JOIN selected s ON s.id=r.reported_student_id WHERE ${period(Prisma.sql`r.created_at`)})`;
      const [summary] = await tx.$queryRaw<
        {
          registered: number;
          verified: number;
          likes: number;
          firstMatches: number;
          reconnections: number;
          conversations: number;
          activeUsers: number;
          matchRate: number;
        }[]
      >(
        Prisma.sql`${events} SELECT count(*) FILTER(WHERE kind='REGISTERED')::int registered,count(*) FILTER(WHERE kind='VERIFIED')::int verified,count(*) FILTER(WHERE kind='LIKE')::int likes,${pairs(Prisma.sql`kind='FIRST_MATCH'`)} AS "firstMatches",${pairs(Prisma.sql`kind='REMATCH'`)} reconnections,${pairs(Prisma.sql`kind='CONVERSATION'`)} conversations,count(DISTINCT student_id) FILTER(WHERE kind IN ${activityKinds})::int AS "activeUsers",coalesce(round(100.0*count(DISTINCT student_id) FILTER(WHERE kind='LIKE' AND student_id IN(SELECT student_id FROM e WHERE kind IN('FIRST_MATCH','REMATCH')))/nullif(count(DISTINCT student_id) FILTER(WHERE kind='LIKE'),0),2),0)::float AS "matchRate" FROM e`
      );
      const definitions: [string, string, Prisma.Sql][] = [
        [
          'registration',
          'Đăng ký và xác thực theo thời gian',
          Prisma.sql`${events} SELECT (occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS "day",count(*) FILTER(WHERE kind='REGISTERED')::int registered,count(*) FILTER(WHERE kind='VERIFIED')::int verified FROM e WHERE kind IN('REGISTERED','VERIFIED') GROUP BY 1 ORDER BY 1`,
        ],
        [
          'profiles',
          'Trạng thái hồ sơ hiện tại',
          Prisma.sql`${current} SELECT CASE WHEN account_status='NGUNG_SU_DUNG' THEN 'DEACTIVATED' WHEN account_status<>'HOAT_DONG' THEN 'LOCKED' WHEN visibility IS NULL THEN 'INCOMPLETE' WHEN visibility<>'CON_HOAT_DONG' OR moderation_hidden THEN 'HIDDEN' ELSE 'ACTIVE' END status,count(*)::int count FROM selected WHERE ${period(Prisma.sql`created_at`)} GROUP BY 1 ORDER BY 1`,
        ],
        [
          'connections',
          'Lượt thích và kết nối theo thời gian',
          Prisma.sql`${events} SELECT (occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS "day",count(*) FILTER(WHERE kind='LIKE')::int likes,${pairs(Prisma.sql`kind='FIRST_MATCH'`)} "firstMatches",${pairs(Prisma.sql`kind='REMATCH'`)} reconnections FROM e WHERE kind IN('LIKE','FIRST_MATCH','REMATCH') GROUP BY 1 ORDER BY 1`,
        ],
        [
          'matchRates',
          'Tỷ lệ ghép đôi theo khoa, khóa và nhóm sở thích',
          Prisma.sql`${events}, dimensions AS (SELECT e.*,d.dimension,d.label FROM e CROSS JOIN LATERAL (SELECT 'faculty'::text dimension,coalesce(e.faculty,'Chưa có') label UNION ALL SELECT 'cohort',coalesce(e.cohort,'Chưa có') UNION ALL SELECT DISTINCT 'interestGroup',coalesce(i->>'group','Chưa phân nhóm') FROM jsonb_array_elements(e.interests) i) d WHERE kind IN('LIKE','FIRST_MATCH','REMATCH')), liked AS(SELECT DISTINCT dimension,label,student_id FROM dimensions WHERE kind='LIKE'), matched AS(SELECT DISTINCT dimension,label,student_id FROM dimensions WHERE kind IN('FIRST_MATCH','REMATCH')) SELECT l.dimension,l.label,count(*)::int "likingUsers",count(m.student_id)::int "matchedUsers",round(100.0*count(m.student_id)/nullif(count(*),0),2)::float rate FROM liked l LEFT JOIN matched m USING(dimension,label,student_id) GROUP BY l.dimension,l.label ORDER BY l.dimension,l.label`,
        ],
        [
          'conversations',
          'Cuộc trò chuyện và mức hoạt động',
          Prisma.sql`${events} SELECT (occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS "day",${pairs(Prisma.sql`kind='CONVERSATION'`)} "createdConversations",count(*) FILTER(WHERE kind='MESSAGE')::int messages,count(DISTINCT student_id) FILTER(WHERE kind='MESSAGE')::int "messagingUsers" FROM e WHERE kind IN('CONVERSATION','MESSAGE') GROUP BY 1 ORDER BY 1`,
        ],
        [
          'reportedAccounts',
          'Mức độ bị báo cáo của tài khoản',
          Prisma.sql`${current} , per_account AS (SELECT count(*) reports,count(*) FILTER(WHERE r.status::text IN('CHO_DUYET','DANG_XU_LY')) pending FROM selected_reports r GROUP BY r.reported_student_id) SELECT CASE WHEN reports=1 THEN '1 báo cáo' WHEN reports<=3 THEN '2–3 báo cáo' ELSE 'Từ 4 báo cáo' END "reportLevel",count(*)::int accounts,count(*) FILTER(WHERE pending>0)::int "accountsPending" FROM per_account GROUP BY 1 ORDER BY min(reports)`,
        ],
        [
          'violations',
          'Loại vi phạm và số đã xử lý',
          Prisma.sql`${current} SELECT reason_category::text category,count(*)::int reports,count(*) FILTER(WHERE status::text='DA_XU_LY')::int resolved,count(*) FILTER(WHERE status::text='BAC_BO')::int rejected FROM selected_reports GROUP BY reason_category ORDER BY reports DESC,category`,
        ],
        [
          'interests',
          'Sở thích phổ biến hiện tại',
          Prisma.sql`${current} SELECT i.name,count(DISTINCT p.student_id)::int students FROM public.profile_interests p JOIN selected s ON s.id=p.student_id JOIN public.interests i ON i.id=p.interest_id WHERE ${period(Prisma.sql`s.created_at`)} GROUP BY i.id,i.name ORDER BY students DESC,i.name`,
        ],
        [
          'sanctions',
          'Cảnh báo, tạm khóa và cấm tài khoản',
          Prisma.sql`${events} SELECT kind action,count(*)::int decisions,count(DISTINCT student_id)::int students FROM e WHERE kind IN('WARN','SUSPEND','BAN') GROUP BY kind ORDER BY kind`,
        ],
        [
          'semesters',
          'Kết nối theo học kỳ',
          Prisma.sql`${events} SELECT s.name,${pairs(Prisma.sql`e.kind='FIRST_MATCH'`)} "firstMatches",${pairs(Prisma.sql`e.kind='REMATCH'`)} reconnections FROM student_private.semesters s LEFT JOIN e ON (e.occurred_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN s.starts_on AND s.ends_on AND e.kind IN('FIRST_MATCH','REMATCH') WHERE (${query.semesterId ?? null}::uuid IS NULL OR s.id=${query.semesterId ?? null}::uuid) GROUP BY s.id,s.name,s.starts_on ORDER BY s.starts_on`,
        ],
      ];
      const reports: AnalyticsReport[] = [];
      for (const [key, title, sql] of definitions)
        reports.push({ key, title, rows: await tx.$queryRaw<AnalyticsRow[]>(sql) });
      const [meta] = await tx.$queryRaw<
        { asOf: Date; coverageStart: Date }[]
      >`SELECT now() AS "asOf",analytics_started_at AS "coverageStart" FROM student_private.application_settings WHERE singleton`;
      return {
        ...meta,
        summary,
        reports,
        definitions: {
          timezone: 'Asia/Ho_Chi_Minh',
          matchRate: 'Percentage of students who liked and matched within the selected period.',
          activity: 'Likes, first matches, reconnections and sent messages.',
          profileAndInterestReports:
            'Current state of accounts registered within the selected period.',
          eventDimensions: 'Faculty, cohort and account status captured when the event occurred.',
          pairs:
            'Each match or conversation is logged once per participant without any value that links the two, so pair counts are participant events divided by two. With a faculty or cohort filter, a pair across groups counts as one half.',
        },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  );
}
