import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { createPrismaClient, getDatabaseUrl } from '../../src/database/prisma.js';
import { AppError } from '../../src/shared/errors/AppError.js';
import { getSupabaseServiceRoleConfig, supabaseAdmin } from '../../src/supabase/supabase.js';
import {
  buildDemoAccounts,
  DEMO_PASSWORD,
  ensureDemoAuthUsers,
  upsertDemoAccounts,
  type DemoAccount,
} from './demo-accounts.js';
import { readDemoModerationState, upsertDemoRelations } from './demo-relations.js';

const seedEnvironmentSchema = z.object({
  DEMO_SEED_CONFIRM: z.literal('YES'),
  NODE_ENV: z.string().optional(),
}).refine((env) => env.NODE_ENV !== 'production');

const databaseUrlSchema = z.string().url().refine((url) => /^postgres(?:ql)?:\/\//.test(url));
const dayMs = 86_400_000;

// M16 / SEQ-12 / State-TaiKhoan: use the Auth Admin API on an explicit demo target.
export function getDemoSeedConfig(env: NodeJS.ProcessEnv) {
  if (!seedEnvironmentSchema.safeParse(env).success) {
    throw new AppError(400, 'Đặt DEMO_SEED_CONFIRM=YES trên môi trường demo.', 'DEMO_SEED_TARGET_REQUIRED');
  }

  let databaseUrl: string;
  let supabaseUrl: string;
  try {
    databaseUrl = databaseUrlSchema.parse(getDatabaseUrl({
      ...env,
      DATABASE_URL: env.DATABASE_URL || env.DIRECT_DATABASE_URL,
    }));
    supabaseUrl = getSupabaseServiceRoleConfig(env).url;
  } catch {
    throw new AppError(400, 'Kiểm tra URL PostgreSQL, SUPABASE_URL và service-role key.', 'DEMO_SEED_INVALID_CONFIG');
  }

  const authHost = new URL(supabaseUrl).hostname;
  const database = new URL(databaseUrl);
  const authProject = /^([a-z0-9-]+)\.supabase\.co$/.exec(authHost)?.[1];
  const dbProject = /^db\.([a-z0-9-]+)\.supabase\.co$/.exec(database.hostname)?.[1]
    ?? (database.hostname.endsWith('.pooler.supabase.com') ? database.username.split('.')[1] : undefined);
  if (authProject && dbProject && authProject !== dbProject) {
    throw new AppError(400, 'Supabase Auth và PostgreSQL phải cùng dự án demo.', 'DEMO_SEED_PROJECT_MISMATCH');
  }

  return { databaseUrl };
}

// M16 / SEQ-12: date the fixtures inside the two latest regular semester windows.
export function getDemoSemesterAnchors(now: Date): readonly [Date, Date] {
  if (!z.date().safeParse(now).success) {
    throw new AppError(400, 'Ngày tham chiếu học kỳ không hợp lệ.', 'DEMO_SEED_INVALID_DATE');
  }

  const year = new Date(now.getTime() + 7 * 3_600_000).getUTCFullYear();
  const anchors = [year - 1, year].flatMap((academicYear) => [
    new Date(Date.UTC(academicYear, 2, 1, 2)),
    new Date(Date.UTC(academicYear, 9, 1, 2)),
  ]).filter((start) => start.getTime() + 21 * dayMs <= now.getTime());

  return [anchors[anchors.length - 2], anchors[anchors.length - 1]];
}

function accountSummary(accounts: readonly DemoAccount[]) {
  return accounts.map((account) => ({
    Email: account.email,
    'Vai trò': account.role,
    'Xác thực': account.verificationStatus ?? '—',
    'Tài khoản': account.accountStatus,
    'Hồ sơ': account.visibility,
    'Mật khẩu demo': DEMO_PASSWORD,
  }));
}

export function renderDemoAccountsMarkdown(accounts: readonly DemoAccount[]): string {
  const header = '# Tài khoản demo Đợt 3\n\n'
    + 'Dùng một dự án Supabase demo, bật hook `public.custom_access_token_hook` để JWT nhận vai trò và áp dụng [migration Đợt 3](database/DATABASE-INSTRUCTION.md#đợt-3--dữ-liệu-demo).\n\n'
    + 'Trong `.env` của `backend`, đặt `DEMO_SEED_CONFIRM=YES`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` và `DATABASE_URL` hoặc `DIRECT_DATABASE_URL` của cùng dự án. Chạy các lệnh sau trong `backend`.\n\n'
    + '```bash\nnpm run prisma:generate\nnpm run db:seed:demo\n```\n\n'
    + 'Seed đồng bộ dữ liệu nghiệp vụ theo 30 email cố định. Nếu một email đã có chủ sở hữu ngoài bộ demo, seed báo xung đột. Mật khẩu trong bảng là mật khẩu khởi tạo. Khi chạy lại, seed giữ mật khẩu hiện tại của các tài khoản đã tạo. Seed in bảng và cập nhật tài liệu này sau khi ghi dữ liệu.\n\n';

  const summary = accountSummary(accounts);
  return [
    header.trimEnd(),
    '',
    `| ${Object.keys(summary[0]).join(' | ')} |`,
    '| --- | --- | --- | --- | --- | --- |',
    ...summary.map((row) => `| ${Object.values(row).map((value) => `\`${value}\``).join(' | ')} |`),
    '',
  ].join('\n');
}

async function seedDemo(): Promise<void> {
  const { databaseUrl } = getDemoSeedConfig(process.env);
  const anchors = getDemoSemesterAnchors(new Date());
  const accounts = buildDemoAccounts(anchors);
  const client = createPrismaClient({ DATABASE_URL: databaseUrl });

  try {
    // M16 / SEQ-12 / Constraint-07: verify the database before the first Auth mutation.
    try {
      await client.profile.findFirst({ select: { lop: true, location: { select: { studentId: true } } } });
      await client.lichSuXuLy.findFirst({ select: { id: true } });
      const [migration] = await client.$queryRaw<{ ready: boolean }[]>`
        SELECT count(*) = 3 AS ready FROM pg_enum
        WHERE enumtypid = 'public.notification_type'::regtype
          AND enumlabel IN ('TAI_KHOAN_BI_KHOA', 'QUYEN_DA_THAY_DOI', 'HO_SO_BI_KIEM_DUYET')
      `;
      if (!migration.ready) throw new Error('Missing demo notification types');
    } catch {
      throw new AppError(500, 'Không truy cập được database demo hoặc thiếu migration Đợt 3.', 'DEMO_SEED_DATABASE_NOT_READY');
    }

    const authIds = await ensureDemoAuthUsers(accounts, supabaseAdmin);
    try {
      await client.$transaction(async (tx) => {
        // C3 / C4 / SEQ-26 / SEQ-28 / Constraint-07: commit audit with the demo changes.
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(24529001)::text`;
        const moderationState = await readDemoModerationState(tx, authIds);
        const seededAccounts = await upsertDemoAccounts(tx, accounts, authIds);
        await upsertDemoRelations(tx, seededAccounts, anchors, moderationState);
      }, { maxWait: 15_000, timeout: 240_000 });
    } catch (error) {
      if (error instanceof AppError) throw error;
      const detail = z.object({ code: z.string().regex(/^P\d{4}$/) }).safeParse(error);
      const code = detail.success ? ` (${detail.data.code})` : '';
      throw new AppError(500, `Giao dịch seed thất bại${code}. Chạy lại để dùng các tài khoản Auth đã tạo.`, 'DEMO_SEED_WRITE_FAILED');
    }

    console.table(accountSummary(accounts));
    try {
      const path = new URL('../../../docs/SEED-ACCOUNTS.md', import.meta.url);
      await writeFile(path, renderDemoAccountsMarkdown(accounts), 'utf8');
    } catch {
      throw new AppError(500, 'Database đã được seed nhưng không ghi được docs/SEED-ACCOUNTS.md.', 'DEMO_SEED_DOCS_WRITE_FAILED');
    }
  } finally {
    await client.$disconnect();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  seedDemo().catch((error: unknown) => {
    console.error(error instanceof AppError ? `[${error.code}] ${error.message}` : '[DEMO_SEED_FAILED] Seed thất bại.');
    process.exitCode = 1;
  });
}
