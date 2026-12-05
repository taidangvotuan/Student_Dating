# Live UIT pilot acceptance

Run against a disposable pilot deployment with the real frontend, Express API,
Supabase Auth and PostgreSQL, and Redis connected. Use a fresh database or reset
the synthetic fixtures before rerunning. The journey opts two profiles in to
Discovery and creates a match, messages, a report, a suspension and a block.

Configure these environment variables without committing their values:

- `PILOT_E2E_LIVE=1` to opt in.
- `PILOT_E2E_WEB_URL` and `PILOT_E2E_API_URL` with the deployment origins.
- `PILOT_E2E_A_EMAIL`, `PILOT_E2E_B_EMAIL`, `PILOT_E2E_MODERATOR_EMAIL`,
  and `PILOT_E2E_ADMIN_EMAIL`, with the corresponding `_PASSWORD` variables
  using the same prefixes. Each must be a distinct synthetic, invited, confirmed
  UIT account aged 18 or older, with its designated app role.

Start with both student profiles hidden and clean interaction and moderation
records. Keep other fixture profiles hidden. Use the default Discovery criteria
for both students.

From the frontend directory:

```sh
npx playwright test --config=playwright.live.config.ts
```

Without opt-in, Playwright reports the suite as skipped. There are no browser
traces, screenshots or videos in the live suite. The demo and mocked-pilot suites
can run independently without a deployment.
