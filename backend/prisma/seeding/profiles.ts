// The legacy random-UUID seeder bypassed Supabase Auth and violated student FKs.
// The supported fixture creates Auth users, roster identities and approved drafts.
// It refuses any database except an empty, explicitly disposable loopback stack.
throw new Error(
  'Legacy profile seeding is disabled. Use node test/fixtures/seed-live-pilot.mjs with PILOT_E2E_DISPOSABLE=1 and synthetic accounts.'
);
