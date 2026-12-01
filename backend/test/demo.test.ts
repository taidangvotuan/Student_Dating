import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AppError } from '../src/shared/errors/AppError.js';

// M16 / SEQ-12 / State-TaiKhoan: refuse to provision accounts without a demo target.
test('the demo CLI requires explicit opt-in even when runtime credentials are present', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'prisma/seeding/demo.ts'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    encoding: 'utf8',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DEMO_SEED_CONFIRM: '',
      DATABASE_URL: 'postgresql://demo:demo@127.0.0.1:54322/postgres',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    },
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /DEMO_SEED_TARGET_REQUIRED/);
});

test('the seed rejects production and inconsistent remote project references', async () => {
  const { getDemoSeedConfig } = await import('../prisma/seeding/demo.js');
  const env = {
    NODE_ENV: 'test',
    DEMO_SEED_CONFIRM: 'YES',
    DATABASE_URL: 'postgresql://postgres:demo@db.second-project.supabase.co:5432/postgres',
    SUPABASE_URL: 'https://first-project.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  };

  assert.throws(
    () => getDemoSeedConfig({ ...env, NODE_ENV: 'production' }),
    (error) => error instanceof AppError && error.code === 'DEMO_SEED_TARGET_REQUIRED'
  );
  assert.throws(
    () => getDemoSeedConfig(env),
    (error) => error instanceof AppError && error.code === 'DEMO_SEED_PROJECT_MISMATCH'
  );
});

// M16 / SEQ-12: keep past-semester samples available beside current activity.
test('semester anchors cover both semester windows and start from Vietnam time', async () => {
  const { getDemoSemesterAnchors } = await import('../prisma/seeding/demo.js');
  const anchors = getDemoSemesterAnchors(new Date('2026-12-01T08:00:00Z'));

  assert.equal(anchors[0].toISOString(), '2026-03-01T02:00:00.000Z');
  assert.equal(anchors[1].toISOString(), '2026-10-01T02:00:00.000Z');
});
