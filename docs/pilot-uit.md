# Student Dating pilot

[Staging runbook](staging-runbook.md) · [SE100 OOAD](se100/README.md) · [Local acceptance and pending staging checks](implementation-acceptance.md).

## Bring up staging

1. Provision a separate Supabase project and Redis instance. Apply all 26 checked-in Supabase migrations to an empty database. For an existing database, compare its recorded versions and schema with the repository first. Rehearse reconciliation on a disposable copy.
2. Enable email confirmation in Supabase Auth, set the frontend origin and allowlist its full `/login` confirmation redirect, and enable the Custom Access Token hook defined in the migrations. Use email/password authentication for pilot signup. Keep the service-role key and DB URLs in backend deployment secrets.
3. Supply the values in the backend and frontend env examples. Set the backend `PILOT_WEB_ORIGIN` to the exact staging frontend origin. Set frontend `VITE_APP_MODE=pilot` and `VITE_PILOT_SUPPORT_URL` to the staffed support channel. Configure frontend hosting with a fallback to `index.html` for client routes such as `/login` and `/chat/*`. Start the backend and verify `/health`, both dependency status routes, and Socket.IO from the staging frontend.
4. Run the frontend and backend CI jobs. The Render staging hook is opt-in through repository variable `PILOT_STAGING_AUTO_DEPLOY` and secret `RENDER_STAGING_DEPLOY_HOOK_URL`. Verify the hook targets staging before enabling it. For local DB checks, run `supabase start` from the backend directory, then run the SQL suites against that disposable stack with `psql -v ON_ERROR_STOP=1 -f supabase/tests/<suite>.sql`. Use synthetic test identities and clear them before onboarding actual participants.

<a id="control-admissions"></a>

## Signup and eligibility

Students aged 18 or older with an email under `.edu.vn` can join without a roster, student ID or staff approval. Signups require a name, birthday and explicit acceptance of the current terms. Supabase verifies the email with a six-digit OTP. The administrative account list masks addresses and omits student names. A lookup of one exact address is audited.

Before rollout, publish the community rules, review the terms and nominate a person to answer appeals and deletion requests. Verify the link in `VITE_PILOT_SUPPORT_URL` on a signed-out browser and on a suspended account. Check the request queue separately from the account restoration action.

Student eligibility requires a confirmed `.edu.vn` email, age 18+ and an account that is not deactivated. Deactivation, suspension and a permanent ban revoke access to dating APIs. App roles live in `public.user_roles`. Moderators and admins only oversee the pilot: they see the moderation, admin and settings pages, never discovery, likes, chat or a dating profile, and the API answers their dating requests with `403 STAFF_NOT_ALLOWED`. A staff member who also wants to take part needs a separate student account. Seed the first staging admin from an eligible, confirmed test account using authorized database access. Subsequent admins can use the role API.

## Staging acceptance

- Use two distinct `.edu.vn` student accounts and a moderator. Verify refusal for a non-`.edu.vn` domain (for example Gmail), a look-alike such as `fakeedu.vn`, an underage student and an unconfirmed email. Verify that **Khám phá** and **Đã thích** show the **Đã xác thực email sinh viên** badge for eligible profiles. Check that discovery requests and results omit GPS and distance fields.
- Start with two published profiles that have never matched. A first unanswered like creates one `DUOC_THICH` for the target. Repeating the like creates no duplicate. Liking back or skipping marks that notice read. A like from an unpublished sender is held until publication and a qualifying inbox read. Reconnect likes stay private.
- On desktop and mobile, complete profiles, like from both accounts, check the worker creates one `GHEP_DOI` with both recipients, open the one resulting conversation, exchange messages, and follow a notification. Repeat with parallel likes and after restarting the backend with queued matching work. Disconnect Socket.IO, change state from another client, and check REST synchronization on reconnect.
- Try reading a conversation with a third account. Block from one participant and check discovery, likes and message sends from both sides. Submit a report without an attachment. Verify ordinary users cannot review it. Apply a suspension, check REST and realtime access, then restore with an admin and check the audit row.
- In **Quản trị › Tài khoản**, check that emails are masked and no names are shown, that looking up a reported account's ID keeps its email masked, that each lookup adds an `ACCOUNT_LOOKUP` audit row without the address, and that **Thống kê** has no per-pair or per-student report.

## Pilot operations

Name a lead moderator, backup and support contact before announcing the pilot. Default to 20 participants in week one and at most 50 after review. Target an initial response to reports within 24 hours. Suspend pilot outreach and escalate to the deployment owner if age checks, privacy safeguards or moderation coverage fail. Acknowledge deletion requests through the published support channel, verify account ownership, and handle them through authorized administration.

Use counts and ratios over each pilot week:

- **Confirmation:** new signups with a confirmed email divided by all signups in the same cohort.
- **Empty feed:** unique active participants whose first page has zero results divided by participants who loaded that page. Aggregate `discovery.feed.retrieved` events with `offset=0` and inspect `returnedCount`. Publish only counts and ratios.
- **Two-way chat:** matches with a message from both participants within 24 hours of matching, divided by matches at least 24 hours old. Derive this from timestamps and sender IDs. Chat bodies are unnecessary.
- **Moderation response:** time from creation to the first report history entry, plus counts of reports still awaiting a first response after 24 hours.

Alert on repeated API failures, matching retries and pending matching work. Poll `GET /api/users/pilot/operations` with a moderator or admin session for aggregate pending and retrying match jobs and reports overdue for an initial response. Review these metrics after one and two weeks before adding another cohort.

## Automated acceptance

- From `frontend`, run `npm run test:e2e` for the desktop/mobile demo and `npm run test:e2e:pilot` for browser tests with simulated services.
- The **Pilot E2E with disposable services** CI job starts local Supabase and Redis, applies migrations, creates four synthetic accounts and runs the browser against the real API. The job uses an empty database and makes changes to its fixture accounts.
- To run the same browser suite against isolated staging, set `PILOT_E2E_LIVE=1`, `PILOT_E2E_WEB_URL`, `PILOT_E2E_API_URL` and the `PILOT_E2E_{A,B,MODERATOR,ADMIN}_{EMAIL,PASSWORD}` pairs through your environment. From `frontend`, run `npx --no-install playwright test --config=playwright.live.config.ts`. Use fresh, email-confirmed `.edu.vn` fixtures with the corresponding roles. A and B must start hidden, with no matches, messages or reports, and no other profiles should be discoverable. Do not use participant accounts. The test modifies visibility, interactions, messages, reports and moderation status, so reset the fixtures before retrying.
- The release gate is a passing live run and a separate staging check of confirmation-email delivery, rejection of ineligible signups and recovery after backend restart. Report simulated and live coverage independently.
