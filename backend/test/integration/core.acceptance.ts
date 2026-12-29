import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Destructive only to uniquely named synthetic fixtures on the disposable local stack.
const required = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing acceptance configuration: ${name}`);
  return value;
};
const database = new URL(required('DATABASE_URL'));
const authUrl = new URL(required('SUPABASE_URL'));
const apiUrl = new URL(required('PILOT_E2E_API_URL'));
const mailUrl = new URL(required('MAILPIT_URL'));
if (
  process.env.PILOT_E2E_DISPOSABLE !== '1' ||
  database.hostname !== '127.0.0.1' ||
  database.port !== '54322' ||
  authUrl.hostname !== '127.0.0.1' ||
  authUrl.port !== '54321' ||
  !['127.0.0.1', 'localhost'].includes(apiUrl.hostname) ||
  !['127.0.0.1', 'localhost'].includes(mailUrl.hostname)
) {
  throw new Error(
    'Core acceptance requires an explicitly disposable loopback stack.'
  );
}
const db = new PrismaClient({ datasources: { db: { url: database.href } } });
const anon = required('SUPABASE_ANON_KEY');
const service = createClient(
  authUrl.origin,
  required('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } }
);
const newClient = () =>
  createClient(authUrl.origin, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const suffix = Date.now().toString(36) + randomBytes(3).toString('hex');
const password = 'Aa1!' + randomBytes(24).toString('base64url');
const actors = ['a', 'b', 'reviewer'].map((kind) => ({
  kind,
  email: `core-${kind}-${suffix}@gm.uit.edu.vn`,
  client: newClient(),
  token: '',
  id: '',
}));
let step = 'initialize';
const pass = (name: string) => console.log(`PASS core: ${name}`);
const png = new Uint8Array(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2ioAAAAASUVORK5CYII=',
    'base64'
  )
);
type Envelope = { data?: Record<string, unknown>; code?: string };
async function api(
  token: string,
  path: string,
  expected: number,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST'
): Promise<Record<string, unknown>> {
  const response = await fetch(new URL(`/api${path}`, apiUrl), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  assert.equal(response.status, expected, `HTTP ${method} ${path} status`);
  const envelope = (await response.json()) as Envelope;
  return envelope.data ?? (envelope as Record<string, unknown>);
}
async function mailCode(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const listing = await fetch(new URL('/api/v1/messages?limit=100', mailUrl));
    assert.equal(listing.status, 200, 'Mailpit list status');
    const body = (await listing.json()) as {
      messages?: Array<{ ID: string; To?: Array<{ Address: string }> }>;
    };
    const message = body.messages?.find((entry) =>
      entry.To?.some((to) => to.Address === email)
    );
    if (message) {
      const response = await fetch(
        new URL(`/api/v1/message/${message.ID}`, mailUrl)
      );
      const content = (await response.json()) as {
        Text?: string;
        HTML?: string;
      };
      const code = /\b\d{6}\b/.exec(content.Text ?? content.HTML ?? '')?.[0];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('No six-digit confirmation code received by local Mailpit.');
}
async function passwordSignIn(
  client: SupabaseClient,
  email: string
): Promise<string> {
  const result = await client.auth.signInWithPassword({ email, password });
  assert.ok(!result.error && result.data.session, 'Password sign-in succeeds');
  return result.data.session.access_token;
}

try {
  step = 'open signup rejects non-student addresses';
  const outsider = await newClient().auth.signUp({
    email: `core-outsider-${suffix}@gmail.com`,
    password,
    options: { data: { terms_accepted: true, terms_version: '2026-12-29', fullname: 'Synthetic outsider', birthday: '2000-01-01' } },
  });
  assert.ok(outsider.error, 'A non-*.edu.vn address cannot sign up');
  pass(step);
  const [a, b, reviewer] = actors;
  step = 'real signup and six-digit email confirmation';
  const signup = await a.client.auth.signUp({
    email: a.email,
    password,
    options: {
      data: { terms_accepted: true, terms_version: '2026-12-29', fullname: 'Untrusted signup label', birthday: '2000-01-01' },
    },
  });
  assert.ok(
    !signup.error && signup.data.user,
    'Any *.edu.vn student can sign up without a roster'
  );
  assert.equal(
    signup.data.session,
    null,
    'Unconfirmed signup must not create an authenticated session'
  );
  a.id = signup.data.user.id;
  const code = await mailCode(a.email);
  const wrongCode = (code[0] === '0' ? '1' : '0') + code.slice(1);
  const invalid = await a.client.auth.verifyOtp({
    email: a.email,
    token: wrongCode,
    type: 'signup',
  });
  assert.ok(invalid.error, 'Wrong email OTP is rejected');
  const verified = await a.client.auth.verifyOtp({
    email: a.email,
    token: code,
    type: 'signup',
  });
  assert.ok(
    !verified.error && verified.data.session,
    'Six-digit OTP verifies the account'
  );
  a.token = verified.data.session.access_token;
  pass(step);

  step = 'confirmed student email is the verification';
  const initial = await api(a.token, '/account/status', 200);
  assert.equal(initial.verified, true);
  assert.equal(initial.restrictionReason, null);
  assert.equal(initial.restrictionEndsAt, null);
  const rules = await fetch(new URL('/api/account/community-rules', apiUrl));
  assert.equal(rules.status, 200);
  const { data: publicRules } = (await rules.json()) as { data: { communityRules: string } };
  assert.deepEqual(Object.keys(publicRules), ['communityRules']);
  assert.ok(publicRules.communityRules);
  await api(a.token, '/account/requests', 422, { kind: 'DELETION', confirm: false });
  await api(a.token, '/account/requests', 422, { kind: 'DELETION', confirm: true, studentId: a.id });
  await api(a.token, '/account/requests', 403, { kind: 'APPEAL', message: 'No restriction' });
  await api(a.token, '/account/requests/queue', 403);
  assert.deepEqual(await api(a.token, '/account/requests', 200), []);
  assert.equal(Object.hasOwn(initial, 'identity'), false);
  await api(a.token, '/account/enroll', 404, { studentNumber: 'CORE' });
  for (const path of ['/users/me', '/users/verification']) {
    assert.deepEqual(await api(a.token, path, 200), {
      id: a.id,
      role: 'USER',
      emailVerified: true,
    });
  }
  await api(a.token, '/users/verification', 404, {
    cardUrl: 'https://example.com/card.jpg',
  });
  for (const path of ['/profile/preferences', '/discovery/criteria']) {
    await api(a.token, path, 422, { minAge: 18, maxDistanceKm: null }, 'PUT');
    const criteria = await api(
      a.token,
      path,
      200,
      {
        minAge: 19,
        preferredGender: 'Nu',
        preferredFaculty: 'FIT',
        preferredCohort: '2022',
        verifiedOnly: true,
      },
      'PUT'
    );
    assert.equal(criteria.minAge, 19);
    assert.equal(criteria.preferredGender, 'Nu');
    assert.equal(criteria.preferredFaculty, 'FIT');
    assert.equal(criteria.preferredCohort, '2022');
    assert.equal(criteria.verifiedOnly, true);
    assert.equal(Object.hasOwn(criteria, 'maxDistanceKm'), false);
  }
  const criteria = await api(a.token, '/discovery/criteria', 200);
  assert.equal(Object.hasOwn(criteria, 'maxDistanceKm'), false);
  const profile = await api(a.token, '/profile', 200);
  assert.equal(profile.schoolDomain, 'gm.uit.edu.vn');
  assert.ok(
    profile.searchPreference && typeof profile.searchPreference === 'object'
  );
  assert.equal(Object.hasOwn(profile.searchPreference, 'maxDistanceKm'), false);
  await api(
    a.token,
    '/profile',
    422,
    { fullName: 'Identity override' },
    'PATCH'
  );
  pass(step);

  step = 'create isolated reader and reviewer';
  for (const actor of [b, reviewer]) {
    const created = await service.auth.admin.createUser({
      email: actor.email,
      password,
      email_confirm: true,
      user_metadata: {
        terms_accepted: true,
        terms_version: '2026-12-29',
        fullname: 'Synthetic Core Acceptance',
        birthday: '2000-01-01',
      },
    });
    assert.ok(
      !created.error && created.data.user,
      'Synthetic companion created'
    );
    actor.id = created.data.user.id;
    actor.token = await passwordSignIn(actor.client, actor.email);
  }
  await db.$executeRaw`UPDATE public.user_roles SET role='MODERATOR' WHERE user_id=${reviewer.id}::uuid`;
  pass(step);

  step = 'deactivation and current-session password reauthentication';
  const oldOtpToken = a.token;
  await api(a.token, '/account/deactivate', 200, {});
  await api(a.token, '/profile', 403);
  await api(oldOtpToken, '/account/reactivate', 401, {});
  a.token = await passwordSignIn(a.client, a.email);
  await api(oldOtpToken, '/account/reactivate', 401, {});
  await api(a.token, '/account/reactivate', 200, {});
  await api(a.token, '/profile', 200);
  pass(step);

  step = 'private signed upload, bytes validation, and overwrite prevention';
  const upload = await api(a.token, '/media/upload-url', 200, {
    contentType: 'image/png',
  });
  const assetId = String(upload.assetId);
  const path = String(upload.path);
  const uploadToken = String(upload.token);
  const stored = await a.client.storage
    .from('media-content')
    .uploadToSignedUrl(path, uploadToken, png, { contentType: 'image/png' });
  assert.ok(!stored.error, 'Signed image upload succeeds');
  const finalized = await api(a.token, '/media/finalize', 200, { assetId });
  assert.equal(finalized.sizeBytes, png.byteLength);
  await api(a.token, '/media/finalize', 200, { assetId });
  await api(b.token, '/media/finalize', 404, { assetId });
  const overwrite = await a.client.storage
    .from('media-content')
    .uploadToSignedUrl(path, uploadToken, png, {
      contentType: 'image/png',
      upsert: true,
    });
  assert.ok(
    overwrite.error,
    'Signed upload token cannot overwrite finalized bytes even with x-upsert'
  );
  const direct = await b.client.storage.from('media-content').download(path);
  assert.ok(direct.error, 'Direct storage reads are denied');
  const publicRead = await fetch(
    new URL(`/storage/v1/object/public/media-content/${path}`, authUrl)
  );
  assert.ok(!publicRead.ok, 'Bucket has no anonymous public reads');
  const ownerRead = await api(a.token, `/media/${assetId}`, 200);
  const bytes = await fetch(String(ownerRead.url));
  assert.equal(bytes.status, 200, 'Owner signed read succeeds');
  assert.deepEqual(new Uint8Array(await bytes.arrayBuffer()), png);
  await api(b.token, `/media/${assetId}`, 404);
  await api(reviewer.token, `/media/${assetId}`, 404);
  const mislabeled = await api(a.token, '/media/upload-url', 200, {
    contentType: 'image/jpeg',
  });
  const spoof = await a.client.storage
    .from('media-content')
    .uploadToSignedUrl(String(mislabeled.path), String(mislabeled.token), png, {
      contentType: 'image/jpeg',
    });
  assert.ok(
    !spoof.error,
    'Storage accepts upload metadata before application byte validation'
  );
  await api(a.token, '/media/finalize', 422, { assetId: mislabeled.assetId });
  await api(b.token, '/profile', 422, { avatarAssetId: assetId }, 'PATCH');
  pass(step);

  step = 'revision assignment and public approval controls';
  const updated = await api(
    a.token,
    '/profile',
    200,
    { bio: 'Core acceptance approved biography', avatarAssetId: assetId },
    'PATCH'
  );
  const revision = updated.pendingRevision as { id: string; status: string; version: number };
  assert.ok(revision?.id);
  assert.equal(revision.status, 'PENDING');
  assert.equal(updated.approvedRevision, null);
  const reviewPath = `/moderation/profiles/${revision.id}/review`;
  const decision = {
    version: revision.version,
    decision: 'APPROVED',
    reason: 'Synthetic acceptance review',
  };
  await api(a.token, reviewPath, 403, decision);
  await api(reviewer.token, reviewPath, 403, decision);
  await api(reviewer.token, `/media/${assetId}`, 404);
  await api(
    reviewer.token,
    `/moderation/profiles/${revision.id}/claim`,
    200,
    {}
  );
  await api(reviewer.token, `/media/${assetId}`, 200);
  await api(b.token, `/media/${assetId}`, 404);
  const repeated = await api(
    a.token,
    '/profile',
    200,
    { bio: 'Core acceptance approved biography', avatarAssetId: assetId },
    'PATCH'
  );
  assert.deepEqual(repeated.pendingRevision, updated.pendingRevision);
  await api(reviewer.token, reviewPath, 200, decision);
  await api(b.token, `/media/${assetId}`, 404);
  await api(a.token, '/profile', 200, { visibility: 'CON_HOAT_DONG' }, 'PATCH');
  await api(b.token, `/media/${assetId}`, 200);
  pass(step);

  step = 'manual image moderation hides only the reported asset and preserves evidence';
  const report = await api(b.token, '/reports', 201, {
    reportedStudentId: a.id,
    reasonCategory: 'NOI_DUNG_KHONG_PHU_HOP',
    context: { type: 'IMAGE', id: assetId },
    reasonNote: 'Synthetic image evidence',
  });
  const reportId = String(report.id);
  // Remove revision permission to prove the independent report-assignment path.
  await db.$executeRaw`UPDATE student_private.profile_revisions SET assigned_to=NULL WHERE id=${revision.id}::uuid`;
  await api(b.token, `/media/${assetId}`, 200);
  await api(reviewer.token, `/reports/${reportId}/claim`, 200, {});
  await api(reviewer.token, `/reports/${reportId}/status`, 200, {
    status: 'DA_XU_LY',
    moderationAction: 'HIDE_CONTENT',
    decision: 'Confirmed image violation',
    version: report.updatedAt,
  }, 'PATCH');

  const ownerProfile = await api(a.token, '/profile', 200);
  assert.equal((ownerProfile.approvedRevision as { avatarModerationHidden: boolean }).avatarModerationHidden, true);
  await api(a.token, '/profile', 422, { avatarAssetId: assetId }, 'PATCH');
  const [publicProfile] = await db.$queryRaw<
    { published: boolean; bio: string; avatar: string | null }[]
  >`SELECT student_private.is_profile_published(${a.id}::uuid) published, projection->>'bio' bio, projection->>'avatarAssetId' avatar
    FROM (SELECT student_private.public_profile(${a.id}::uuid) projection) projected`;
  assert.deepEqual(publicProfile, {
    published: true,
    bio: 'Core acceptance approved biography',
    avatar: null,
  });
  await api(reviewer.token, `/media/${assetId}`, 200);
  await api(b.token, `/media/${assetId}`, 404);
  pass(step);

  step = 'one profile report across 20 HTTP submissions with varying context IDs';
  const base = { reportedStudentId: b.id, reasonCategory: 'SPAM' };
  await api(a.token, '/reports', 201, { ...base, context: { type: 'PROFILE', id: b.id } });
  await api(a.token, '/reports', 409, base);
  await api(a.token, '/reports', 409, { ...base, context: { type: 'PROFILE' } });
  for (let i = 3; i < 20; i++) {
    const expected = i < 5 ? 422 : 429;
    const result = await api(a.token, '/reports', expected, {
      ...base, context: { type: 'PROFILE', id: randomUUID() },
    });
    if (expected === 429) assert.equal(result.code, 'RATE_LIMITED');
  }
  assert.equal(await db.report.count({
    where: { reporterId: a.id, reportedStudentId: b.id },
  }), 1);
  pass(step);
  console.log(
    'PASS core acceptance: real Auth, email OTP, open *.edu.vn signup, lifecycle, Storage, and reviewer media ACL'
  );
} catch (error) {
  // Avoid printing response objects, account credentials, signed URLs, email bodies, or tokens.
  const detail =
    error instanceof assert.AssertionError
      ? error.message.replace(/\n[\s\S]*/, '')
      : error instanceof Error && /^No six-digit/.test(error.message)
        ? error.message
        : 'See failing phase; sensitive service details suppressed.';
  console.error(`FAIL core: ${step}: ${detail}`);
  process.exitCode = 1;
} finally {
  // Preserve test audit history and keep synthetic actors outside subsequent discovery runs.
  for (const actor of actors.filter((item) => item.id)) {
    await db.$executeRaw`UPDATE public.profiles SET visibility='BI_AN' WHERE student_id=${actor.id}::uuid`;
  }
  await db.$disconnect();
}
