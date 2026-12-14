# Student Dating

UIT pilot triển khai theo PDF: xem [nghiệm thu](docs/implementation-acceptance.md), [API](docs/API.md) và [Supabase/Render staging](docs/staging-runbook.md).

## React MVP (local demo)

The runnable frontend is in `frontend/`; no backend services or environment variables are needed for demo mode.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Open **http://127.0.0.1:5173** and select **Trải nghiệm demo**. Use `npm` instead of `npm.cmd` on macOS/Linux. See the [frontend guide](frontend/README.md) for the complete demo flow, feature branches, checks and backend integration boundaries.

## UIT pilot

Use the [pilot runbook](docs/pilot-uit.md) to prepare staging and complete the release checks.

## Backend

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

2. Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, and `REDIS_URL` in `.env`. Redis is required for the Socket.IO Redis adapter; the application does not start without it. Use credentials for your own Supabase project; never commit `.env` or expose the service role key to clients.

   AI moderation of profile photos and bios uses `AI_MODERATION_PROVIDER`:
   - `mock` (default): flags keywords for moderators and never approves or rejects a profile by itself.
   - `gemini`: requires `GEMINI_API_KEY` (optional `GEMINI_MODEL`) and sends profile photos and bios to Google for analysis, so tell pilot users before you enable it.
   - `self-hosted`: requires `SELF_HOSTED_AI_URL` for an OpenAI-compatible endpoint (optional `SELF_HOSTED_AI_MODEL`, `SELF_HOSTED_AI_API_KEY`).

   The server refuses to start when the selected provider is missing its key or URL.

3. Apply the database migrations. See [Database migrations (Supabase)](#database-migrations-supabase).

4. Generate the Prisma client and start the development server:

   ```sh
   npm run prisma:generate
   npm run dev
   ```

The server runs at `http://localhost:3000`. For production, run `npm run build` followed by `npm start`.

## Database migrations (Supabase)

The SQL files in `backend/supabase/migrations` define the database schema. They run in filename (timestamp) order. Do not use `npm run db:push` or `npm run prisma:migrate` on a shared database: Prisma would try to manage a schema it does not own.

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
