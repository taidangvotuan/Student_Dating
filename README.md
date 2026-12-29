# Student Dating

Xem [hồ sơ OOAD SE100 và hướng dẫn vấn đáp](docs/se100/README.md), [nghiệm thu](docs/implementation-acceptance.md), [API](docs/API.md) và [Supabase/Render staging](docs/staging-runbook.md).

## React MVP (local demo)

The runnable frontend is in `frontend/`; no backend services or environment variables are needed for demo mode.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open **http://127.0.0.1:5173** and select **Trải nghiệm demo**. Use `npm` instead of `npm.cmd` on macOS/Linux. See the [frontend guide](frontend/README.md) for the complete demo flow, feature branches, checks and backend integration boundaries.

## Student Dating pilot

Use the [pilot runbook](docs/pilot-uit.md) to prepare staging and complete the release checks. To try the admin and moderation screens locally, see [Local demo accounts](#local-demo-accounts-admin-moderator-students).

Signup requires a student email under `.edu.vn`, age 18+, acceptance of the current terms and email OTP confirmation. Community rules are available during signup and from the account page. Set `VITE_PILOT_SUPPORT_URL` before building the frontend to display the support link. Appeals and deletion requests also work in the app without an external link.

Students can choose whether to share their verified school email domain. Their complete email stays private from other students. Display names, bios and photos go through moderation together.

A first unanswered like from a published profile can create `DUOC_THICH`. A held like can surface on a later inbox read after publication. Reconnect likes stay private. The worker creates `GHEP_DOI` only on a new or restored match.

## Backend

See the [local test results](docs/implementation-acceptance.md), [remaining staging checks](docs/staging-runbook.md) and [main branch rules](.github/rulesets/README.md).

Student Dating is a backend application for a student-focused dating platform.

## Tools and SDKs

| Tool / SDK | Purpose |
|------------|---------|
| Node.js 22+ and npm | Runtime and package management |
| TypeScript and Express | Typed application code and HTTP server |
| Supabase JavaScript SDK | Server-side authentication verification |
| Prisma | PostgreSQL data access |

## Run locally

Prerequisites: Node.js 22+, npm, and configured Supabase, PostgreSQL, and Redis services.

1. Install dependencies and create your local environment file:

   ```sh
   cd backend
   npm install
   ```

2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, and `REDIS_URL` in `.env`. Use credentials for your own Supabase project. Never commit `.env` or expose the service role key to clients.

   Redis must be reachable at startup for Socket.IO and [shared API rate limits](docs/API.md#api-rate-limits). The limits per 60 seconds are 600 requests per IP, 240 per verified account and 5 report submissions per account. For direct connections, leave `HTTP_TRUSTED_PROXIES` unset. Behind a reverse proxy, list only trusted proxy IPs or CIDRs in this setting so clients can have separate IP quotas.

   Set `PILOT_WEB_ORIGIN` to the frontend origin without a path. Production requires this setting. Development defaults to localhost and 127.0.0.1 on port 5173. The HTTP server and Socket.IO enforce the same browser origin policy.

   Choose the provider for display name, photo and bio moderation with `AI_MODERATION_PROVIDER`.
   - `mock` (default): flags keywords for moderators and never approves or rejects a profile by itself.
   - `gemini` requires `GEMINI_API_KEY` and supports `GEMINI_MODEL`. Tell pilot users before enabling the transfer of display names, photos and bios to Google for analysis.
   - `self-hosted`: requires `SELF_HOSTED_AI_URL` for an OpenAI-compatible endpoint (optional `SELF_HOSTED_AI_MODEL`, `SELF_HOSTED_AI_API_KEY`).

   The server refuses to start when the selected provider is missing its key or URL.

   When the provider is overloaded or rate limited (HTTP 408, 429, 500, 502, 503, 504) or a request times out, the worker retries after 30 seconds, then doubles the wait each time up to 15 minutes, and waits at least as long as the provider's `Retry-After` header. These retries do not count toward the 3 attempts a revision gets, up to 20 of them (about 4 hours); after that they count like other errors. A revision whose 3 attempts fail stays pending for a moderator, with AI status `FAILED`.

3. Apply the database migrations. See [Database migrations (Supabase)](#database-migrations-supabase).

4. Generate the Prisma client and start the development server:

   ```sh
   npm run prisma:generate
   npm run dev
   ```

The server runs at `http://localhost:3000`. For production, run `npm run build` followed by `npm start`.

## Database migrations (Supabase)

The 26 SQL migrations in `backend/supabase/migrations`, through `20261229030000_study_filters.sql`, define the database schema. Apply them in timestamp order. Avoid `npm run db:push` and `npm run prisma:migrate` on shared databases because the schema is managed by Supabase migrations.

Run all commands from `backend/`. The Supabase CLI runs through `npx` (use `npx.cmd` in Windows PowerShell). The local stack needs Docker Desktop.

### Local database

1. First run: start the local stack. On a new database, the CLI applies every migration:

   ```sh
   npx supabase@3 start
   npx supabase@3 status
   ```

   `status` prints the local API URL, service role key and database URL (port `54322`) for `.env`.

2. After pulling new code, compare the migration files with the database history, then apply the missing ones:

   ```sh
   npx supabase@3 migration list
   npx supabase@3 migration up
   ```

   In `migration list`, a version in the `local` column with an empty `remote` column has not been applied yet.

3. To rebuild the local database from scratch, run `npx supabase@3 db reset`. **This deletes all local data**, including test accounts.

### Local demo accounts (admin, moderator, students)

These accounts exist only in your local Supabase stack. The seed script refuses any database other than `127.0.0.1:54322`. Never create them on staging or the pilot project.

| Role | Email | Password |
|------|-------|----------|
| `ADMIN` | `local-admin@gm.uit.edu.vn` | `Pilot-x6YEuxsMANMDbm` |
| `MODERATOR` | `local-moderator@gm.uit.edu.vn` | `Pilot-T6auLLsWnYGBZH` |
| `USER` (student A) | `local-student-a@gm.uit.edu.vn` | `Pilot-qBL6skWEgUPwgc` |
| `USER` (student B) | `local-student-b@gm.uit.edu.vn` | `Pilot-agJSrxRVCa6vEF` |

1. Create the accounts. The script only runs on an empty database, so run `npx supabase@3 db reset` first if the stack already has accounts. From `backend/` in PowerShell:

   ```powershell
   $status = npx.cmd supabase@3 status -o json 2>$null | ConvertFrom-Json
   $env:PILOT_E2E_DISPOSABLE = '1'
   $env:DATABASE_URL = $status.DB_URL
   $env:SUPABASE_URL = $status.API_URL
   $env:SUPABASE_SERVICE_ROLE_KEY = $status.SERVICE_ROLE_KEY
   $env:PILOT_E2E_ADMIN_EMAIL = 'local-admin@gm.uit.edu.vn'
   $env:PILOT_E2E_ADMIN_PASSWORD = 'Pilot-x6YEuxsMANMDbm'
   $env:PILOT_E2E_MODERATOR_EMAIL = 'local-moderator@gm.uit.edu.vn'
   $env:PILOT_E2E_MODERATOR_PASSWORD = 'Pilot-T6auLLsWnYGBZH'
   $env:PILOT_E2E_A_EMAIL = 'local-student-a@gm.uit.edu.vn'
   $env:PILOT_E2E_A_PASSWORD = 'Pilot-qBL6skWEgUPwgc'
   $env:PILOT_E2E_B_EMAIL = 'local-student-b@gm.uit.edu.vn'
   $env:PILOT_E2E_B_PASSWORD = 'Pilot-agJSrxRVCa6vEF'
   node test/fixtures/seed-live-pilot.mjs
   ```

   The accounts are email-confirmed. Their profiles are approved but hidden (`BI_AN`). Students aged 18 or older sign up with a `.edu.vn` email and confirm a six-digit code.

2. Optional: fill the app with sample data. In the same PowerShell window, run:

   ```powershell
   node test/fixtures/seed-demo-data.mjs
   ```

   The script adds 24 fictional UIT students with generated avatars, bios and interests. It creates a catalog, two semesters, 11 matches with chats, one-way likes, a block, notifications, reports and pending profile reviews. It also makes A and B visible. Run the live Playwright suite on a separate clean fixture where the two students still have hidden profiles.

   Every sample student signs in with the password `Demo-UIT-2026`, using the email `demo.<key>@gm.uit.edu.vn`, for example `demo.ngocanh@gm.uit.edu.vn`. The keys are in [seed-demo-data.mjs](backend/test/fixtures/seed-demo-data.mjs). Some students show special states:

   | Email | Password | State |
   |-------|----------|-------|
   | `demo.khanhlinh@gm.uit.edu.vn` | `Demo-UIT-2026` | Reported `demo.thanhdat` for a scam message; the moderator already has the report |
   | `demo.giahuy@gm.uit.edu.vn`, `demo.thuha@gm.uit.edu.vn` | `Demo-UIT-2026` | Profile update waiting for review |
   | `demo.haiyen@gm.uit.edu.vn`, `demo.huuphuc@gm.uit.edu.vn` | `Demo-UIT-2026` | New profile waiting for review, not discoverable yet |
   | `demo.minhchau@gm.uit.edu.vn` | `Demo-UIT-2026` | Hidden profile |
   | `demo.quangvinh@gm.uit.edu.vn` | `Demo-UIT-2026` | Deactivated account; signing in offers to reactivate it after you enter the password again |

3. Switch the frontend to pilot mode. In `frontend/.env`, set `VITE_APP_MODE=pilot`, `VITE_API_URL` to the backend URL (the `PORT` in `backend/.env`), and `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the `API_URL` and `PUBLISHABLE_KEY` from `npx supabase@3 status`. Restart `npm run dev` after you change `.env`.

4. Start the backend and frontend, open **http://localhost:5173** and sign in. The admin sees **Kiểm duyệt** (`/moderation`), **Quản trị** (`/admin`) and **Cài đặt**; the moderator sees **Kiểm duyệt** and **Cài đặt**. Staff accounts have no **Khám phá**, **Lượt thích**, **Trò chuyện** or **Hồ sơ** pages, and the API refuses them the dating endpoints; use the student accounts to try those.

### Supabase cloud (staging or pilot)

Back up the database first, and read the [staging runbook](docs/staging-runbook.md) before you change a project that holds real data.

```sh
npx supabase@3 link --project-ref <project-ref>
npx supabase@3 migration list --remote
npx supabase@3 db push --remote --dry-run
npx supabase@3 db push --remote
```

`--dry-run` lists the migrations that would run without changing anything. Run the final `db push` only after you have checked that list.

### Adding a migration

Create a new file with `npx supabase@3 migration new <short_name>`, write the SQL, then apply it locally with `npx supabase@3 migration up`. Never edit a migration that is already on `main`: other databases have recorded it as applied and will not run it again. If you also change `prisma/schema.prisma`, run `npm run prisma:generate`.

### Troubleshooting

An error such as `column "ai_status" does not exist` means the database is missing a migration. Run `npx supabase@3 migration list` to find it, then `npx supabase@3 migration up`.
