import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoAccounts, ensureDemoAuthUsers } from '../prisma/seeding/demo-accounts.js';
import { createSupabaseAdminClient } from '../src/supabase/supabase.js';

const semesters = [new Date('2026-01-15T00:00:00Z'), new Date('2026-09-15T00:00:00Z')] as const;
const authEnv = {
  SUPABASE_URL: 'https://demo.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'demo-service-role-for-tests',
};

describe('Demo accounts', () => {
  it('covers student verification states, staff roles and both semesters', () => {
    const accounts = buildDemoAccounts(semesters);
    const students = accounts.filter(({ role }) => role === 'USER');

    assert.equal(accounts.length, 30);
    assert.equal(new Set(accounts.map(({ email }) => email)).size, 30);
    assert.ok(accounts.every(({ email }) => /^2452\d{4}@gm\.uit\.edu\.vn$/.test(email)));
    assert.equal(accounts.filter(({ role }) => role === 'MODERATOR').length, 4);
    assert.equal(accounts.filter(({ role }) => role === 'ADMIN').length, 2);
    assert.deepEqual(
      Object.fromEntries(
        ['DA_XAC_THUC', 'CHO_DUYET', 'CHUA_XAC_THUC', 'TU_CHOI'].map((status) => [
          status,
          students.filter(({ verificationStatus }) => verificationStatus === status).length,
        ])
      ),
      { DA_XAC_THUC: 18, CHO_DUYET: 3, CHUA_XAC_THUC: 2, TU_CHOI: 1 }
    );
    assert.ok(students.some(({ accountStatus }) => accountStatus === 'TAM_KHOA'));
    assert.ok(students.some(({ accountStatus }) => accountStatus === 'KHOA_VINH_VIEN'));
    assert.ok(students.some(({ visibility }) => visibility === 'BI_AN'));
    assert.ok(students.some(({ visibility }) => visibility === 'BI_KHOA'));
    assert.ok(students.every(({ className, bio, interests }) => className && bio && interests.length >= 3));
    assert.deepEqual(new Set(accounts.map(({ createdAt }) => createdAt.toISOString().slice(0, 7))),
      new Set(['2026-01', '2026-09']));
  });

  it('reuses a previously seeded Auth user on retry', async () => {
    const account = buildDemoAccounts(semesters)[0]!;
    const id = '953125dc-b152-4993-a7be-32aef44e3d8d';
    const users: object[] = [];
    const supabaseAdmin = createSupabaseAdminClient(authEnv, {
      global: {
        fetch: async (input, init) => {
          const request = new Request(input, init);
          if (request.method === 'GET') return Response.json({ users, aud: 'authenticated' });
          if (request.method !== 'POST' || users.length) {
            return Response.json({ error_code: 'email_exists', msg: 'Email already exists' }, { status: 422 });
          }

          const body = await request.json();
          if (body.email_confirm !== true || !body.user_metadata?.fullname || !body.user_metadata?.birthdate) {
            return Response.json({ msg: 'Missing signup metadata' }, { status: 422 });
          }
          const user = {
            id,
            aud: 'authenticated',
            email: body.email,
            email_confirmed_at: '2026-09-20T00:00:00Z',
            created_at: '2026-09-20T00:00:00Z',
            app_metadata: body.app_metadata,
            user_metadata: body.user_metadata,
          };
          users.push(user);
          return Response.json(user);
        },
      },
    });

    assert.equal((await ensureDemoAuthUsers([account], supabaseAdmin)).get(account.email), id);
    assert.equal((await ensureDemoAuthUsers([account], supabaseAdmin)).get(account.email), id);
    assert.equal(users.length, 1);
  });

  it('rejects an existing Auth account outside the demo before provisioning the batch', async () => {
    const [available, taken] = buildDemoAccounts(semesters);
    const supabaseAdmin = createSupabaseAdminClient(authEnv, {
      global: {
        fetch: async (input, init) => {
          const request = new Request(input, init);
          assert.equal(request.method, 'GET');
          return Response.json({
            users: [{
              id: '27fcc9c3-ab92-43ec-8d2f-411162f57961',
              aud: 'authenticated',
              email: taken!.email,
              created_at: '2026-09-20T00:00:00Z',
              app_metadata: { provider: 'email', providers: ['email'] },
              user_metadata: {},
            }],
            aud: 'authenticated',
          });
        },
      },
    });

    await assert.rejects(ensureDemoAuthUsers([available!, taken!], supabaseAdmin), {
      name: 'AppError',
      code: 'DEMO_AUTH_EMAIL_COLLISION',
    });
  });
});
