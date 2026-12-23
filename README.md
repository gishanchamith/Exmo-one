# EXMO One

Unified event management platform for EXMO.

## Stack

- Next.js App Router, React, TypeScript, Node.js
- Supabase Auth and PostgreSQL
- Vercel Hobby deployment target

## Local setup

1. Install Node.js 22.18+ and npm.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the Supabase project URL, publishable key, and server-only secret key.
4. Disable public signups in the Supabase Auth settings. For a new project, create the first trusted administrator in Supabase Auth with a confirmed email before running the migrations.
5. Apply every file in `supabase/migrations/` in filename order and run `supabase/seed.sql` to create the EXMO ’27 edition, initial committees, and role definitions.
6. Replace the example UUID in `supabase/bootstrap_admin.sql` with the existing Auth administrator's id and run the script. It initializes the profile if needed and grants the first Chairperson membership.
7. Sign in as the Chairperson and use Organization to add units. Create member logins, memberships, and permitted roles from Members.
8. Configure Supabase Auth redirect URLs to include your local URL (`http://localhost:3000/**`) and deployed URL.
9. Start with `npm run dev`.

The sign-in page uses Supabase email/password authentication. Public self-registration is disabled in the local configuration. The hosted database also enforces administrative provisioning through Auth app metadata. After applying the signup guard, create any additional accounts through Members. Dashboard metrics and activity reflect records visible to the signed-in user.

## Member account provisioning

Authorized leaders create accounts from **People & Structure → Members → Create a new member account**. Executive leaders with event-wide `members.manage` access can create accounts across their event. Committee, subcommittee, and department leaders can create accounts only in their unit and its managed descendants. PostgreSQL checks the selected unit before Supabase Auth Admin creates the login, and membership/role policies check it again when the member is attached.

Account creation does not send a Supabase email. The form generates a temporary password and displays it once to the authorized leader. Share it privately with the member. On first sign-in, EXMO One directs them to set a private password of at least 12 characters; they then sign in again with that password. Use **Add an existing account to another unit** when the person already has an EXMO One login.

Set `SUPABASE_SECRET_KEY` in local `.env.local` and the Vercel project's server environment variables. Get the secret from the Supabase project's API keys settings. Keep the name server-only; never prefix it with `NEXT_PUBLIC_` or put its value in source control. The public publishable key remains the key used for browser/session data access.

Meeting reports are organized by committee or subcommittee. They capture a summary, discussion topics and decisions, assigned follow-up actions, and related Google Drive or Docs links. Every signed-in EXMO account can read reports across committees; existing manager and assignee permissions still control edits. Creator and last-editor details are tracked in `20261222200000_meeting_visibility_and_audit.sql`. Meeting reports require the `meetings.manage` role permission to create or edit.

## Governance and event preparation

The coordination workspace includes requests between units, assigned approvals, risks/issues, weekly reports, and department readiness. EXMO One does not store or track financial data.

Event preparation includes exhibitor applications and readiness, programme sessions, a venue/zone directory, resource reservations, volunteer shifts and attendance, and sponsor deliverables. PostgreSQL enforces schedule/resource/volunteer conflicts. Contact data for exhibitors, volunteers, and sponsors is restricted by role and organizational-unit scope.

Phase 4 adds live incident response, announcements, readiness, handovers, and emergency fallback. Phase 5 adds closeout reports, committee lessons, authorization-aware search/exports, a database health probe, and read-only event archival. Apply `20261222051841_phase2_governance.sql`, `20261222053711_phase3_event_preparation.sql`, `20261222060053_phase4_live_operations.sql`, and `20261222064510_phase5_closeout_search_archive.sql` after the foundation and meeting migrations, in filename order. Review and apply the SQL files in the hosted Supabase SQL Editor; no Docker is needed for the deployed Vercel/Supabase path.
## Local test accounts

These accounts are optional and only for a local Supabase database. The credentials are for development and must not be used on a hosted project. The local Supabase emulator uses Docker; running the Next.js app against hosted Supabase does not.

| Role | Email | Password |
| --- | --- | --- |
| Chairperson | `chair@exmo.test` | `ExmoLocalAdmin!2027` |
| Marketing Committee Head | `head@exmo.test` | `ExmoLocalHead!2027` |
| Committee Member | `member@exmo.test` | `ExmoLocalMember!2027` |

Use the local Supabase URL and publishable key printed by `npx supabase start` in `.env.local`, then sign in at `http://localhost:3000/login`. These users are inserted by `supabase/seed_local_test_users.sql` after the base event seed.

## Vercel deployment and hosted test users

Vercel deploys the Next.js app; hosted Supabase stores its users and data. Local seed accounts are not deployed to Vercel and are not created in hosted Supabase. Do not use the shared local Chairperson password on a publicly reachable deployment.

For a hosted smoke test, review and manually run `supabase/seed_hosted_test_users.sql` in the hosted project's SQL Editor after applying migrations and `seed.sql`. It creates the three test Auth accounts and role assignments shown above. If you ran an earlier version of that script and sign-in returns a 500, run `supabase/repair_hosted_test_auth.sql`. The script uses known shared passwords; run it only in a project intended for testing, and delete these accounts and their test records after testing. Set the hosted project's URL and publishable key in Vercel's environment variables and add the deployed URL to Supabase Auth redirect URLs.

## Tests and scripts

- `npm run dev` — local development server
- `npm run lint` — ESLint
- `npm run typecheck` — TypeScript checks
- `npm run build` — production build

Run `npm test` for Node built-in tests that cover CSV formula escaping, search input sanitization, and membership management.

The phase-specific pgTAP files are in `supabase/tests/`. Run them against a disposable test database after applying the migrations and seed. The SQL tests are authored but need a PostgreSQL runtime.

After hosted verification, `supabase/cleanup_hosted_test_users.sql` removes only the three temporary Auth test users. It preserves the event seed and database schema; the transaction fails safely if other rows still reference those test profiles.

Database policy tests use pgTAP with `npx supabase test db`; Docker Desktop is required only for the local Supabase stack. Hosted deployment does not use Docker: apply migrations to the hosted Supabase project through the SQL editor, then configure Vercel with that project's URL and publishable key.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) for decisions and the phased plan.

## Hosting note

Free Vercel and Supabase tiers are used for development/pilot hosting. Supabase Free may pause inactive projects, and Vercel Hobby scheduled functions are limited to once daily. Do not rely on this setup for guaranteed event-day availability without a production hosting review.
