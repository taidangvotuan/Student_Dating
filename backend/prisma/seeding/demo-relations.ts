import { createHash } from 'node:crypto';
import { v5 as uuidv5 } from 'uuid';
import { z } from 'zod';
import { AccountStatus, Prisma } from '@prisma/client';
import {
  LichSuXuLyEntrySchema,
  recordLichSuXuLy,
  type LichSuXuLyEntry,
} from '../../src/shared/audit/lich-su-xu-ly.js';
import { AppError } from '../../src/shared/errors/AppError.js';

const namespace = uuidv5('student-dating/dot-3-seed', uuidv5.URL);
const idFor = (key: string) => uuidv5(key, namespace);
const after = (date: Date, minutes: number) => new Date(date.getTime() + minutes * 60_000);
const latest = (...dates: Date[]) => new Date(Math.max(...dates.map((date) => date.getTime())));

const accountSchema = z.object({
  slot: z.number().int().min(1).max(30),
  id: z.uuid(),
  createdAt: z.date(),
  role: z.enum(['USER', 'MODERATOR', 'ADMIN']),
  accountStatus: z.enum(AccountStatus),
  visibility: z.enum(['CON_HOAT_DONG', 'BI_AN', 'BI_KHOA', 'NGUNG_SU_DUNG']),
  verificationStatus: z.enum(['CHUA_XAC_THUC', 'CHO_DUYET', 'DA_XAC_THUC', 'TU_CHOI']).nullable(),
  reviewerId: z.uuid().nullable(),
  submittedAt: z.date().nullable(),
  reviewedAt: z.date().nullable(),
  rejectionReason: z.string().trim().min(1).nullable(),
}).refine((account) => {
  const { verificationStatus, reviewerId, submittedAt, reviewedAt, rejectionReason, createdAt } = account;
  const submitted = verificationStatus !== null && verificationStatus !== 'CHUA_XAC_THUC';
  const reviewed = verificationStatus === 'DA_XAC_THUC' || verificationStatus === 'TU_CHOI';
  return submitted === (submittedAt !== null)
    && reviewed === (reviewerId !== null) && reviewed === (reviewedAt !== null)
    && (verificationStatus === 'TU_CHOI') === (rejectionReason !== null)
    && (!submittedAt || submittedAt >= createdAt)
    && (!reviewedAt || (submittedAt !== null && reviewedAt >= submittedAt));
}, 'Các mốc xác thực phải khớp trạng thái.');

type DemoRelationAccount = z.infer<typeof accountSchema>;
type Audit = LichSuXuLyEntry & { id: string; thoiDiem: Date };
type Notification = Prisma.NotificationUncheckedCreateInput & { id: string; createdAt: Date };

const moderationStateSelect = {
  id: true,
  accountStatus: true,
  userRole: { select: { role: true } },
  profile: { select: { visibility: true } },
  verification: { select: { status: true } },
} satisfies Prisma.StudentSelect;
type DemoModerationState = Prisma.StudentGetPayload<{ select: typeof moderationStateSelect }>;

const restoreReason = 'Khôi phục trạng thái của bộ dữ liệu demo khi chạy lại seed.';

const inputSchema = z.object({
  accounts: z.array(accountSchema).length(30).refine((accounts) =>
    new Set(accounts.map(({ slot }) => slot)).size === 30
    && new Set(accounts.map(({ id }) => id.toLowerCase())).size === 30,
  'Vị trí và UUID của 30 tài khoản phải khác nhau.'),
  anchors: z.tuple([z.date(), z.date()]).refine(([older, recent]) => older < recent),
});

const topics = [
  'đường chạy quanh Hồ Đá', 'buổi chiếu phim của câu lạc bộ',
  'quán cà phê gần cổng UIT', 'góc ngồi học ở thư viện',
  'trận cầu lông cuối tuần', 'buổi triển lãm ảnh ở Thủ Đức',
  'buổi tập guitar ở Nhà văn hóa Sinh viên', 'hội sách ở trung tâm thành phố',
];

const reportCases = [
  { reporter: 1, target: 2, reviewer: 25, status: 'CHO_DUYET', reason: 'SPAM', note: 'Mục giới thiệu lặp lại nội dung mời vào nhóm bán hàng.' },
  { reporter: 3, target: 4, reviewer: 27, status: 'DANG_XU_LY', reason: 'GIA_MAO', note: 'Tên trên hồ sơ giống tên ban chủ nhiệm câu lạc bộ mình.' },
  { reporter: 5, target: 17, reviewer: 25, status: 'DA_XU_LY', reason: 'QUAY_ROI', note: 'Phần giới thiệu nhắc đích danh mình với lời lẽ xúc phạm.', lock: 'TAM_KHOA' },
  { reporter: 6, target: 7, reviewer: 27, status: 'BAC_BO', reason: 'KHAC', note: 'Mình tưởng nhóm học chung trong giới thiệu là nhóm thu phí.' },
  { reporter: 9, target: 10, reviewer: 26, status: 'CHO_DUYET', reason: 'NOI_DUNG_KHONG_PHU_HOP', note: 'Hồ sơ có lời lẽ công kích sinh viên các khoa khác.' },
  { reporter: 11, target: 12, reviewer: 28, status: 'DANG_XU_LY', reason: 'SPAM', note: 'Mục giới thiệu xuất hiện cùng một quảng cáo ở nhiều ngày.' },
  { reporter: 13, target: 18, reviewer: 26, status: 'DA_XU_LY', reason: 'LUA_DAO', note: 'Hồ sơ mời đóng tiền vào tài khoản cá nhân để nhận học bổng.', lock: 'KHOA_VINH_VIEN' },
  { reporter: 14, target: 15, reviewer: 28, status: 'BAC_BO', reason: 'GIA_MAO', note: 'Mình nghi hồ sơ dùng tên của người khác vì hai bạn trùng tên.' },
] as const;

// C2 / SEQ-20 / SEQ-21 / SEQ-22 / Constraint-02; C7 / SEQ-24; C3 / C4 / SEQ-26 / SEQ-28 / Constraint-07.
export function buildDemoRelations(
  accounts: readonly DemoRelationAccount[],
  anchors: readonly [Date, Date]
) {
  const parsed = inputSchema.safeParse({ accounts, anchors });
  if (!parsed.success) {
    throw new AppError(422, parsed.error.issues[0].message, 'DEMO_RELATIONS_INVALID');
  }

  const bySlot = new Map(parsed.data.accounts.map((account) => [account.slot, account]));
  const get = (slot: number) => {
    const account = bySlot.get(slot);
    if (!account) throw new AppError(422, `Thiếu tài khoản demo số ${slot}.`, 'DEMO_RELATIONS_INVALID');
    return account;
  };
  const audits: Audit[] = [];
  const notifications: { event: Notification; recipients: { recipientId: string; readAt: Date | null }[] }[] = [];
  const interactions: (Prisma.InteractionCreateManyInput & { createdAt: Date })[] = [];
  const blocks: (Prisma.BlockCreateManyInput & { createdAt: Date })[] = [];
  const notify = (event: Notification, recipients: { recipientId: string; readAt: Date | null }[]) =>
    notifications.push({ event, recipients });

  // C2 / SEQ-20 / SEQ-21, C7 / SEQ-24: a block removes the cancelled pair's mutual likes.
  const matches = topics.map((topic, index) => {
    const first = get(index * 2 + 1);
    const second = get(index * 2 + 2);
    const [studentAId, studentBId] = [first.id, second.id].sort();
    const key = `pair-${first.slot}-${second.slot}`;
    const creation = after(latest(first.reviewedAt ?? first.createdAt, second.reviewedAt ?? second.createdAt), 720 + 90 * index);
    const cancelled = index === 7;
    const match = {
      id: idFor(`match/${key}`),
      studentAId,
      studentBId,
      status: cancelled ? 'DA_HUY' : 'DA_GHEP_DOI',
      createdAt: creation,
      updatedAt: cancelled ? after(creation, 1440) : creation,
    } satisfies Prisma.MatchUncheckedCreateInput;
    const conversation = {
      id: idFor(`conversation/${key}`),
      matchId: match.id,
      status: cancelled ? 'KHONG_HOAT_DONG' : 'HOAT_DONG',
      createdAt: creation,
      updatedAt: creation,
    } satisfies Prisma.ConversationUncheckedCreateInput;

    if (cancelled) {
      blocks.push({ blockerId: first.id, blockedId: second.id, createdAt: match.updatedAt });
    } else {
      interactions.push(
        { actorId: first.id, targetId: second.id, kind: 'THICH', createdAt: after(creation, -90) },
        { actorId: second.id, targetId: first.id, kind: 'THICH', createdAt: creation },
      );
    }

    const messages = [
      `Chào bạn! Bạn có biết ${topic} không?`,
      'Có nè, tuần rồi mình mới đi với mấy bạn cùng lớp.',
      'Hay quá, thứ Bảy này bạn có rảnh không?',
      'Sáng thì mình làm bài nhóm, sau 3 giờ chiều thì được.',
      'Vậy mình gặp ở cổng UIT lúc 3 giờ rưỡi nhé?',
      'Được nha. Nếu trời mưa mình báo lại trước khi đi.',
      'Ok, mình vừa gửi thông tin cho bạn cùng nhóm nữa.',
      'Bạn ấy muốn đi chung thì cứ rủ, càng đông càng vui.',
      'Mình hỏi lại rồi nhắn bạn tối nay nhé.',
      'Cảm ơn bạn! Hẹn cuối tuần nha.',
    ].slice(0, index + 3).map((body, messageIndex) => ({
      id: idFor(`message/${key}/${messageIndex}`),
      conversationId: conversation.id,
      senderId: messageIndex % 2 === 0 ? first.id : second.id,
      body,
      status: 'DA_GUI',
      sentAt: after(creation, 8 + 11 * messageIndex),
      deletedAt: null,
    } satisfies Prisma.MessageUncheckedCreateInput));

    // C2 / SEQ-22: unread counts use the per-participant timestamps in conversation_reads.
    const reads = [first.id, second.id].map((studentId) => ({
      conversationId: conversation.id,
      studentId,
      lastReadAt: after(messages[1].sentAt, 1),
    }));
    conversation.updatedAt = cancelled ? match.updatedAt : messages[messages.length - 1].sentAt;
    notify({
      id: idFor(`notification/match/${key}`), type: 'GHEP_DOI', matchId: match.id, createdAt: creation,
    }, [first.id, second.id].map((recipientId) => ({ recipientId, readAt: after(creation, 5) })));
    for (const message of messages) {
      const recipient = message.senderId === first.id ? reads[1] : reads[0];
      notify({
        id: idFor(`notification/message/${message.id}`),
        type: 'TIN_NHAN_MOI',
        matchId: match.id,
        conversationId: conversation.id,
        actorId: message.senderId,
        metadata: { messageId: message.id },
        createdAt: message.sentAt,
      }, [{ recipientId: recipient.studentId, readAt: recipient.lastReadAt >= message.sentAt ? recipient.lastReadAt : null }]);
    }
    if (cancelled) {
      notify({
        id: idFor(`notification/unmatch/${key}`), type: 'HUY_GHEP_DOI', matchId: match.id, createdAt: match.updatedAt,
      }, [first.id, second.id].map((recipientId) => ({ recipientId, readAt: null })));
    }
    return { match, conversation, messages, reads };
  });

  for (const [from, to] of [[1, 7], [9, 13]]) {
    const blocker = get(from);
    const blocked = get(to);
    blocks.push({ blockerId: blocker.id, blockedId: blocked.id, createdAt: after(latest(blocker.createdAt, blocked.createdAt), 750) });
  }
  // One-way interactions exercise discovery exclusions without introducing undeclared mutual likes.
  for (const base of [1, 9]) {
    for (let offset = 0; offset < 6; offset++) {
      const actor = get(base + offset);
      for (const distance of [2, 3, ...(offset === 1 ? [4] : [])]) {
        const target = get(base + (offset + distance) % 8);
        interactions.push({
          actorId: actor.id,
          targetId: target.id,
          kind: distance === 2 ? 'BO_QUA' : 'THICH',
          createdAt: after(latest(actor.reviewedAt ?? actor.createdAt, target.reviewedAt ?? target.createdAt), 180 + offset * 45 + distance * 10),
        });
      }
    }
  }

  const reports = reportCases.map((item, index) => {
    const reporter = get(item.reporter);
    const target = get(item.target);
    const reviewer = get(item.reviewer);
    const createdAt = after(latest(reporter.createdAt, target.createdAt, reviewer.createdAt), 780 + index * 45);
    const reportId = idFor(`report/${item.reporter}/${item.target}`);
    const context = { id: target.id, type: 'PROFILE' };
    const histories: (Prisma.ReportHistoryUncheckedCreateInput & { id: string; processedAt: Date })[] = [];
    const states: Prisma.ReportHistoryUncheckedCreateInput['toStatus'][] = ['CHO_DUYET'];
    if (item.status !== 'CHO_DUYET') states.push('DANG_XU_LY');
    if (item.status === 'DA_XU_LY' || item.status === 'BAC_BO') states.push(item.status);

    // C3 / SEQ-26 / Constraint-07: report state and both audit trails share the seed transaction.
    for (const [step, toStatus] of states.entries()) {
      const started = toStatus === 'CHO_DUYET';
      const resolved = toStatus === 'DA_XU_LY';
      const dismissed = toStatus === 'BAC_BO';
      const processedAt = after(createdAt, 120 * step);
      const note = started ? 'Đã tiếp nhận vào hàng đợi kiểm duyệt.'
        : resolved ? 'Đã đối chiếu nội dung báo cáo với hồ sơ bị báo cáo.'
          : dismissed ? 'Thông tin đã kiểm tra chưa cho thấy vi phạm.'
            : 'Kiểm duyệt viên đã bắt đầu xác minh nội dung.';
      const fromStatus = states[step - 1] ?? null;
      histories.push({
        id: idFor(`history/${reportId}/${toStatus}`), reportId, reviewerId: reviewer.id,
        fromStatus, toStatus, processedAt, note,
        decision: resolved ? 'Xác nhận vi phạm quy tắc cộng đồng.' : dismissed ? 'Bác bỏ báo cáo.' : null,
        action: resolved && 'lock' in item ? item.lock : null,
      });
      if (fromStatus) {
        const history = histories[histories.length - 1];
        audits.push({
          id: idFor(`audit/report/${reportId}/${toStatus}`), nguoiThucHienId: reviewer.id,
          loaiDoiTuong: 'BAO_CAO', doiTuongId: reportId, sinhVienLienQuanId: target.id,
          hanhDong: 'XU_LY_BAO_CAO', giaTriCu: { status: fromStatus },
          giaTriMoi: { status: toStatus, decision: history.decision, action: history.action },
          lyDo: note, thoiDiem: processedAt,
        });
      }
      notify({
        id: idFor(`notification/report/${reportId}/${toStatus}`),
        type: started ? 'BAO_CAO_TIEP_NHAN' : 'BAO_CAO_CAP_NHAT',
        metadata: { reportId, status: toStatus },
        createdAt: processedAt,
      }, [{ recipientId: reporter.id, readAt: started ? after(processedAt, 10) : null }]);
    }

    const updatedAt = histories[histories.length - 1].processedAt;
    if ('lock' in item) {
      if (target.accountStatus !== item.lock || target.visibility === 'CON_HOAT_DONG') {
        throw new AppError(422, 'Trạng thái khóa demo không khớp quyết định xử lý.', 'DEMO_RELATIONS_INVALID');
      }
      // C3 / State-TaiKhoan / State-HoSoHenHo / Constraint-07: record lock and profile decisions separately.
      audits.push({
        id: idFor(`audit/lock/${target.slot}`), nguoiThucHienId: reviewer.id,
        loaiDoiTuong: 'TAI_KHOAN', doiTuongId: target.id, sinhVienLienQuanId: target.id,
        hanhDong: 'DOI_TRANG_THAI_TAI_KHOAN', giaTriCu: { accountStatus: 'HOAT_DONG' },
        giaTriMoi: { accountStatus: target.accountStatus, reportId },
        lyDo: target.accountStatus === 'TAM_KHOA' ? 'Tạm khóa sau khi xác minh hành vi quấy rối.' : 'Khóa vĩnh viễn sau khi xác minh hành vi lừa đảo.',
        thoiDiem: updatedAt,
      }, {
        id: idFor(`audit/profile/${target.slot}`), nguoiThucHienId: reviewer.id,
        loaiDoiTuong: 'HO_SO', doiTuongId: target.id, sinhVienLienQuanId: target.id,
        hanhDong: 'DOI_TRANG_THAI_HO_SO', giaTriCu: { visibility: 'CON_HOAT_DONG' },
        giaTriMoi: { visibility: target.visibility, reportId },
        lyDo: 'Gỡ hồ sơ khỏi danh sách khám phá sau khi xử lý báo cáo.', thoiDiem: updatedAt,
      });
      const recipient = [{ recipientId: target.id, readAt: null }];
      notify({
        id: idFor(`notification/lock/${target.slot}`), type: 'TAI_KHOAN_BI_KHOA',
        actorId: reviewer.id, metadata: { reportId, accountStatus: target.accountStatus }, createdAt: updatedAt,
      }, recipient);
      notify({
        id: idFor(`notification/profile/${target.slot}`), type: 'HO_SO_BI_KIEM_DUYET',
        actorId: reviewer.id, metadata: { reportId, visibility: target.visibility }, createdAt: updatedAt,
      }, recipient);
    }

    return {
      report: {
        id: reportId, reporterId: reporter.id, reportedStudentId: target.id,
        reasonCategory: item.reason, reasonNote: item.note, context,
        contextFingerprint: createHash('sha256').update(JSON.stringify(context)).digest('hex'),
        status: item.status, createdAt, updatedAt,
      } satisfies Prisma.ReportUncheckedCreateInput,
      histories,
    };
  });

  const administrator = get(29);
  for (const account of parsed.data.accounts) {
    const { id, role, slot, createdAt, submittedAt, reviewedAt, reviewerId, verificationStatus, rejectionReason } = account;
    if (role !== 'USER') {
      // C4 / SEQ-28 / Constraint-07: the first admin is bootstrapped by the system.
      const actorId = slot === 29 ? null : administrator.id;
      const assignedAt = latest(administrator.createdAt, createdAt);
      audits.push({
        id: idFor(`audit/role/${slot}`), nguoiThucHienId: actorId,
        loaiDoiTuong: 'PHAN_QUYEN', doiTuongId: id, sinhVienLienQuanId: id,
        hanhDong: 'DOI_QUYEN', giaTriCu: { role: 'USER' }, giaTriMoi: { role },
        lyDo: slot === 29 ? 'Khởi tạo quản trị viên demo.' : 'Cấp quyền cho nhân sự demo.',
        thoiDiem: assignedAt,
      });
      notify({
        id: idFor(`notification/role/${slot}`), type: 'QUYEN_DA_THAY_DOI',
        actorId, metadata: { role }, createdAt: assignedAt,
      }, [{ recipientId: id, readAt: null }]);
    }
    if (submittedAt) {
      notify({
        id: idFor(`notification/verification/${slot}/submitted`), type: 'XAC_THUC_CHO_DUYET', createdAt: submittedAt,
      }, [{ recipientId: id, readAt: reviewedAt }]);
    }
    if (reviewerId && reviewedAt && verificationStatus) {
      // M16 / SEQ-13 / Constraint-07: model the real verification review audit payload.
      audits.push({
        id: idFor(`audit/verification/${slot}`), nguoiThucHienId: reviewerId,
        loaiDoiTuong: 'XAC_THUC', doiTuongId: id, sinhVienLienQuanId: id,
        hanhDong: verificationStatus === 'TU_CHOI' ? 'TU_CHOI_XAC_THUC' : 'DUYET_XAC_THUC',
        giaTriCu: { status: 'CHO_DUYET' }, giaTriMoi: { status: verificationStatus },
        lyDo: rejectionReason, thoiDiem: reviewedAt,
      });
      notify({
        id: idFor(`notification/verification/${slot}/reviewed`),
        type: verificationStatus === 'TU_CHOI' ? 'XAC_THUC_TU_CHOI' : 'XAC_THUC_DUYET',
        metadata: rejectionReason ? { rejectionReason } : {},
        createdAt: reviewedAt,
      }, [{ recipientId: id, readAt: null }]);
    }
  }

  // Đợt 3: keep current and prior period events for dashboard date-range queries.
  const [olderAnchor, recentAnchor] = parsed.data.anchors;
  for (const events of [blocks, interactions, matches.map(({ match }) => match), reports.map(({ report }) => report)]) {
    if (!events.some(({ createdAt }) => createdAt >= olderAnchor && createdAt < recentAnchor)
      || !events.some(({ createdAt }) => createdAt >= recentAnchor)) {
      throw new AppError(422, 'Dữ liệu quan hệ demo phải trải trên hai học kỳ.', 'DEMO_RELATIONS_INVALID');
    }
  }
  return { interactions, blocks, matches, reports, audits, notifications };
}

// C3 / C4 / State-TaiKhoan / Constraint-07: detect changes before resetting a previously seeded account.
export async function readDemoModerationState(
  tx: Prisma.TransactionClient,
  authIds: ReadonlyMap<string, string>
): Promise<readonly DemoModerationState[] | null> {
  const ids = z.array(z.uuid()).length(30).safeParse([...authIds.values()]);
  if (!ids.success || new Set(ids.data).size !== 30) {
    throw new AppError(422, 'Cần 30 định danh Auth khác nhau để ghi lịch sử demo.', 'DEMO_RELATIONS_INVALID');
  }
  const seeded = await tx.lichSuXuLy.findUnique({ where: { id: idFor('audit/role/29') }, select: { id: true } });
  if (!seeded) return null;
  return tx.student.findMany({ where: { id: { in: ids.data } }, select: moderationStateSelect });
}

async function recordRestoredAccounts(
  tx: Prisma.TransactionClient,
  accounts: readonly DemoRelationAccount[],
  existingAccounts: readonly DemoModerationState[]
) {
  const profilesById = new Map(accounts.map((account) => [account.id, account]));
  for (const old of existingAccounts) {
    const account = profilesById.get(old.id);
    if (!account) continue;
    const changes = [
      ['TAI_KHOAN', 'DOI_TRANG_THAI_TAI_KHOAN', 'accountStatus', old.accountStatus, account.accountStatus],
      ['HO_SO', 'DOI_TRANG_THAI_HO_SO', 'visibility', old.profile?.visibility ?? null, account.visibility],
      ['PHAN_QUYEN', 'DOI_QUYEN', 'role', old.userRole?.role ?? null, account.role],
    ] as const;
    for (const [loaiDoiTuong, hanhDong, field, previous, next] of changes) {
      if (previous === next) continue;
      await recordLichSuXuLy(tx, {
        nguoiThucHienId: null, loaiDoiTuong, doiTuongId: account.id, sinhVienLienQuanId: account.id,
        hanhDong, giaTriCu: { [field]: previous }, giaTriMoi: { [field]: next }, lyDo: restoreReason,
      });
    }
    const previousVerification = old.verification?.status ?? null;
    const status = account.verificationStatus;
    if (previousVerification !== status && (status === 'DA_XAC_THUC' || status === 'TU_CHOI')) {
      await recordLichSuXuLy(tx, {
        nguoiThucHienId: null, loaiDoiTuong: 'XAC_THUC', doiTuongId: account.id, sinhVienLienQuanId: account.id,
        hanhDong: status === 'DA_XAC_THUC' ? 'DUYET_XAC_THUC' : 'TU_CHOI_XAC_THUC',
        giaTriCu: { status: previousVerification }, giaTriMoi: { status }, lyDo: restoreReason,
      });
    }
  }
}

export async function upsertDemoRelations(
  tx: Prisma.TransactionClient,
  accounts: readonly DemoRelationAccount[],
  anchors: readonly [Date, Date],
  existingAccounts: readonly DemoModerationState[] | null = null
): Promise<void> {
  const fixture = buildDemoRelations(accounts, anchors);
  const auditRows = fixture.audits.map(({ id, thoiDiem, ...entry }) => {
    const audit = LichSuXuLyEntrySchema.safeParse(entry);
    if (!audit.success) {
      throw new AppError(422, 'Dữ liệu lịch sử xử lý demo không hợp lệ.', 'DEMO_RELATIONS_INVALID');
    }
    return {
      id, thoiDiem, ...audit.data,
      giaTriCu: audit.data.giaTriCu === null ? Prisma.DbNull : audit.data.giaTriCu as Prisma.InputJsonObject,
      giaTriMoi: audit.data.giaTriMoi === null ? Prisma.DbNull : audit.data.giaTriMoi as Prisma.InputJsonObject,
    };
  });
  try {
    const existingReports = new Map(existingAccounts ? (await tx.report.findMany({
      where: { id: { in: fixture.reports.map(({ report }) => report.id) } },
      select: { id: true, status: true },
    })).map(({ id, status }) => [id, status]) : []);
    for (const { actorId, targetId, ...data } of fixture.interactions) {
      await tx.interaction.upsert({
        where: { actorId_targetId: { actorId, targetId } }, create: { actorId, targetId, ...data }, update: data,
      });
    }
    for (const { blockerId, blockedId, ...data } of fixture.blocks) {
      await tx.block.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId } }, create: { blockerId, blockedId, ...data }, update: data,
      });
      await tx.interaction.deleteMany({
        where: { OR: [{ actorId: blockerId, targetId: blockedId }, { actorId: blockedId, targetId: blockerId }] },
      });
    }

    const matchIds = new Map<string, string>();
    const conversationIds = new Map<string, string>();
    for (const { match, conversation, messages, reads } of fixture.matches) {
      const { id, studentAId, studentBId, ...data } = match;
      const savedMatch = await tx.match.upsert({
        where: { studentAId_studentBId: { studentAId, studentBId } }, create: match, update: data,
      });
      const savedConversation = await tx.conversation.upsert({
        where: { matchId: savedMatch.id }, create: { ...conversation, matchId: savedMatch.id },
        update: { status: conversation.status, createdAt: conversation.createdAt, updatedAt: conversation.updatedAt },
      });
      matchIds.set(id, savedMatch.id);
      conversationIds.set(conversation.id, savedConversation.id);
      for (const { id: messageId, ...message } of messages) {
        const payload = { ...message, conversationId: savedConversation.id };
        await tx.message.upsert({ where: { id: messageId }, create: { id: messageId, ...payload }, update: payload });
      }
      for (const { studentId, lastReadAt } of reads) {
        const key = { conversationId: savedConversation.id, studentId };
        await tx.conversationRead.upsert({
          where: { conversationId_studentId: key }, create: { ...key, lastReadAt }, update: { lastReadAt },
        });
      }
    }
    for (const { report, histories } of fixture.reports) {
      const { id, ...data } = report;
      const previousStatus = existingReports.get(id);
      const correctionAt = previousStatus && previousStatus !== report.status ? new Date() : null;
      await tx.report.upsert({
        where: { id }, create: report, update: { ...data, updatedAt: correctionAt ?? data.updatedAt },
      });
      for (const history of histories) {
        const { id: historyId, ...values } = history;
        await tx.reportHistory.upsert({ where: { id: historyId }, create: history, update: values });
      }
      // C3 / SEQ-26 / Constraint-07: an actual reset appends a transition to both audit trails.
      if (previousStatus && correctionAt) {
        await tx.reportHistory.create({
          data: {
            reportId: id, reviewerId: histories[0].reviewerId, fromStatus: previousStatus, toStatus: report.status,
            note: restoreReason, processedAt: correctionAt,
          },
        });
        await recordLichSuXuLy(tx, {
          nguoiThucHienId: null, loaiDoiTuong: 'BAO_CAO', doiTuongId: id, sinhVienLienQuanId: report.reportedStudentId,
          hanhDong: 'XU_LY_BAO_CAO', giaTriCu: { status: previousStatus }, giaTriMoi: { status: report.status },
          lyDo: restoreReason,
        });
      }
    }
    for (const { hanhDong, doiTuongId, thoiDiem } of auditRows) {
      if (hanhDong === 'DOI_TRANG_THAI_TAI_KHOAN') {
        await tx.student.update({ where: { id: doiTuongId }, data: { updatedAt: thoiDiem } });
      }
      if (hanhDong === 'DOI_TRANG_THAI_HO_SO') {
        await tx.profile.update({ where: { studentId: doiTuongId }, data: { updatedAt: thoiDiem } });
      }
    }
    // Constraint-07: this table's append-only trigger requires INSERT ... ON CONFLICT DO NOTHING.
    await tx.lichSuXuLy.createMany({ data: auditRows, skipDuplicates: true });
    if (existingAccounts) await recordRestoredAccounts(tx, accounts, existingAccounts);
    for (const { event, recipients } of fixture.notifications) {
      const { id, matchId, conversationId, ...data } = event;
      const payload = {
        ...data,
        ...(matchId ? { matchId: matchIds.get(matchId) } : {}),
        ...(conversationId ? { conversationId: conversationIds.get(conversationId) } : {}),
      };
      await tx.notification.upsert({ where: { id }, create: { id, ...payload }, update: payload });
      for (const { recipientId, readAt } of recipients) {
        const key = { notificationId: id, recipientId };
        const receipt = { status: readAt ? 'DA_DOC' : 'CHUA_DOC', readAt, createdAt: event.createdAt } as const;
        await tx.notificationRecipient.upsert({
          where: { notificationId_recipientId: key }, create: { ...key, ...receipt }, update: receipt,
        });
      }
    }
  } catch (error: unknown) {
    throw Object.assign(new AppError(500, 'Không thể ghi các quan hệ demo.', 'DEMO_RELATIONS_WRITE_FAILED'), { cause: error });
  }
}
