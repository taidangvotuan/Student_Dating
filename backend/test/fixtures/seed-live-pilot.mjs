import { PrismaClient } from '@prisma/client';
import { createClient } from '@supabase/supabase-js';

const env = process.env;
function fixtureUrl(value) {
  try {
    return new URL(value ?? '');
  } catch {
    throw new Error('A disposable service URL is missing or invalid.');
  }
}
if (env.PILOT_E2E_DISPOSABLE !== '1') {
  throw new Error('Fixture seeding requires explicit disposable mode.');
}
const db = fixtureUrl(env.DATABASE_URL);
const auth = fixtureUrl(env.SUPABASE_URL);
if (
  db.hostname !== '127.0.0.1' ||
  db.port !== '54322' ||
  auth.hostname !== '127.0.0.1' ||
  auth.port !== '54321'
) {
  throw new Error(
    'Fixture seeding requires the disposable loopback Supabase stack.'
  );
}

// Bind the same validated URL; the schema's DIRECT_DATABASE_URL must never override this guard.
const prisma = new PrismaClient({ datasources: { db: { url: db.href } } });
const supabase = createClient(
  auth.origin,
  env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  {
    auth: { persistSession: false, autoRefreshToken: false },
  }
);
const accounts = [
  { key: 'A', name: 'Pilot Student A', role: 'USER' },
  { key: 'B', name: 'Pilot Student B', role: 'USER' },
  { key: 'MODERATOR', name: 'Pilot Moderator', role: 'MODERATOR' },
  { key: 'ADMIN', name: 'Pilot Admin', role: 'ADMIN' },
].map((account) => ({
  ...account,
  email: env[`PILOT_E2E_${account.key}_EMAIL`],
  password: env[`PILOT_E2E_${account.key}_PASSWORD`],
  studentNumber: `FIXTURE_${account.key}`,
}));

let signupsOpened = false;
try {
  const [state] = await prisma.$queryRaw`
    SELECT
      (SELECT count(*)::int FROM public.students) AS students,
      (SELECT count(*)::int FROM student_private.pilot_invitations) AS invitations
  `;
  if (state.students !== 0 || state.invitations !== 0) {
    throw new Error('Fixture seeding requires an empty pilot database.');
  }
  await prisma.$transaction(async (tx) => {
    for (const { email, password, name, studentNumber } of accounts) {
      if (!email?.endsWith('@gm.uit.edu.vn') || !password) {
        throw new Error('A synthetic UIT account is missing credentials.');
      }
      await tx.$executeRaw`INSERT INTO student_private.pilot_invitations (email) VALUES (${email})`;
      await tx.$executeRaw`INSERT INTO student_private.student_roster
        (student_number,email,full_name,birth_date,faculty,class_name,cohort)
        VALUES(${studentNumber},${email},${name},'2000-01-01'::date,'Software Engineering','SE01','2022')`;
    }
    await tx.$executeRaw`UPDATE student_private.pilot_settings SET signups_open = true WHERE singleton`;
  });

  signupsOpened = true;
  for (const { key, email, password, name, role, studentNumber } of accounts) {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { fullname: name, birthday: '2000-01-01' },
    });
    if (error || !data.user) {
      throw new Error(
        `Unable to create the disposable ${key} account (${error?.code ?? 'no-user'}).`
      );
    }
    if (role !== 'USER') {
      await prisma.$executeRaw`
        UPDATE public.user_roles SET role = ${role}::public."UserRole" WHERE user_id = ${data.user.id}::uuid
      `;
    }
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`INSERT INTO student_private.student_identities(student_id,student_number)
        VALUES(${data.user.id}::uuid,${studentNumber})`;
      await tx.$executeRaw`INSERT INTO student_private.account_controls(student_id) VALUES(${data.user.id}::uuid)`;
      await tx.$executeRaw`INSERT INTO student_private.profile_settings(student_id,display_name)
        VALUES(${data.user.id}::uuid,${name})`;
      await tx.$executeRaw`UPDATE public.profiles SET full_name=${name},birth_date='2000-01-01'::date,
        faculty='Software Engineering',cohort='2022',visibility='BI_AN'
        WHERE student_id=${data.user.id}::uuid`;
      const [revision] =
        await tx.$queryRaw`INSERT INTO student_private.profile_revisions(student_id,bio,version,status,reviewed_at)
        VALUES(${data.user.id}::uuid,'Synthetic approved pilot profile',1,'APPROVED',now()) RETURNING id`;
      await tx.$executeRaw`UPDATE student_private.profile_settings SET approved_revision_id=${revision.id}::uuid
        WHERE student_id=${data.user.id}::uuid`;
    });
  }
} finally {
  try {
    if (signupsOpened) {
      await prisma.$executeRaw`UPDATE student_private.pilot_settings SET signups_open = false WHERE singleton`;
    }
  } finally {
    await prisma.$disconnect();
  }
}
