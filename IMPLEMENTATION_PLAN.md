# EXMO One phased implementation plan

## Current product direction — HR and organization first

EXMO One is primarily the HR and organization system for EXMO's large volunteer pool. The supplied hierarchy is now represented by the idempotent organization seed, including all named subcommittees and reusable role definitions. Faculty and department units remain dynamic because their names were not supplied.

Use [HR_FIRST_ROADMAP.md](HR_FIRST_ROADMAP.md) as the current delivery order. It puts people records, volunteer capacity, cross-committee progress, and committee meetings/Google Workspace ahead of live event preparation. Existing exhibition, venue, resource, live-operations, and closeout modules remain available but are lower priority.

## Phase 0 — discovery and architecture

- Done: reviewed the supplied EXMO One brief and budget-system separation requirement.
- Done: selected a Next.js modular monolith, Supabase Auth/PostgreSQL, and Vercel deployment path.
- Done: identified free-tier, authentication, and hosted migration constraints.

## Phase 1 — core management platform

- Implemented in code: authentication shell, event/organization/membership foundation, project and milestone workflows, task assignment/review/dependencies, committee meeting reports, attendance, actions, Drive links, dashboard, audit, and RLS migrations.
- Verification: lint, TypeScript, and production build pass; HTTP unauthenticated routes redirect to login.
- Hosted setup: initial migrations and seed were run by the owner. The temporary hosted test accounts need the Auth token-field repair in `supabase/repair_hosted_test_auth.sql`. The latest meetings migration still needs to be applied in the SQL Editor.
- Limitation: hosted authenticated workflows and database pgTAP tests are not verified yet. Docker is unavailable and this agent session has no hosted SQL Editor or database-write credential.

## Phase 2 - coordination and governance

- Implemented in code: cross-unit request workflow, comments, approval decisions and status history, risk and issue scoring, weekly reports with immutable snapshots, department roll-up, and budget-system references.
- Improvements: database-enforced workflow transitions, request identity protection, reviewer scope checks, immutable submitted reports, PII-aware visibility, and no duplicated financial ledger.
- Verification: lint, TypeScript, and production build pass. Phase 2 migration and pgTAP test SQL parse successfully. Authenticated database tests need a PostgreSQL test runtime; Docker is unavailable in this session.
- Hosted setup: `20261222051841_phase2_governance.sql` still needs to be applied after Phase 1 and the meetings migration.

## Phase 3 - event preparation

- Implemented in code: exhibitor intake, private contact details, booth assignment, readiness checks, programme schedule, nested venues and zones, resource inventory and reservations, volunteer roster/shift attendance, and sponsor deliverables.
- Improvements: PostgreSQL rejects overlapping programme bookings, resource over-allocation, shift overbooking, volunteer time conflicts, and invalid event relationships. Sensitive exhibitor, sponsor, and volunteer records use narrower RLS visibility.
- Verification: lint, TypeScript, production build, HTTP authentication redirects, and PostgreSQL syntax parsing pass. Phase 3 pgTAP coverage is authored but not executed without a test database.
- Hosted setup: `20261222053711_phase3_event_preparation.sql` still needs to be applied after Phase 2.
## Phase 4 — live operations

- Implemented in code: operations dashboard, incident register and timeline, announcement publishing, readiness checks, shift handovers, emergency contacts, and printable offline fallbacks.
- Improvements: database-enforced incident and handover workflows, event/unit scope checks, audit history, and active emergency details visible to event members.
- Verification: lint, TypeScript, production build, and unauthenticated route smoke pass. Phase 4 pgTAP coverage is authored but cannot run without PostgreSQL.
- Hosted setup: `20261222060053_phase4_live_operations.sql` still needs to be applied after Phase 3.

## Phase 5 — post-event and hardening

- Implemented in code: closeout report submission/review, attendance and outcomes summaries, committee/subcommittee lessons with Google Drive evidence, read-only event archival, authorization-aware search, and CSV exports.
- Improvements: archival requires an approved report, no open incidents, and no pending handovers; database triggers reject later edits across direct and related event records. Exports use RLS, field allowlists, row caps, and spreadsheet-formula escaping. Added a database health probe, response security headers, and compact mobile navigation.
- Verification: `npm test`, lint, TypeScript, production build, HTTP smoke, and SQL statement parsing pass. Unauthenticated exports return 401 and protected pages signal a login redirect. The health endpoint returns 503 until the Phase 5 health-check migration is applied. Phase 5 pgTAP coverage is authored but not executed without a PostgreSQL runtime.
- Hosted setup: `20261222064510_phase5_closeout_search_archive.sql` still needs to be applied after Phase 4.

## Remaining external verification

- Apply the pending meetings and Phase 2–9 migrations in timestamp order to hosted Supabase.
- Run Phase 1–9 pgTAP suites against that database after confirming Auth test accounts work.
- After verification, run `supabase/cleanup_hosted_test_users.sql` to remove the temporary hosted Auth users; it preserves the event seed and schema.
- Complete a signed-in production smoke test, confirm Vercel Hobby eligibility and limits, and configure a tested backup/recovery process before relying on event-day availability.

## Phase exit checks

- Each phase gets a timestamped migration, server-side validation, and RLS policies.
- Each phase gets user workflows and pgTAP coverage where database behavior is involved. Pure utility coverage runs with `npm test`.
- Run `npm run lint`, `npm run typecheck`, and `npm run build` after each phase.
- Never duplicate financial balances, budgets, payments, or expenses from the external budget system.
- Keep test data separate and remove only test users/data after final verification; preserve schema and migrations.

## Phase 6 - HR-first organization and committee visibility

- Implemented in code: idempotent seed structure for the supplied OC chart, reusable leadership/ECR/coordinator roles, HR-first primary navigation, and safe cross-committee aggregate scorecards.
- Security improvement: event-wide permissions now require a role assigned within the Executive Committee. Committee-head permissions remain scoped to their unit, including volunteer contact records.
- Added migration: `20261222071350_hr_first_committee_progress.sql`; it must follow the meetings and Phase 2-5 migrations.
- Added pgTAP coverage: `supabase/tests/phase6_committee_progress_test.sql`.
- Verification: `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build` pass. Hosted pgTAP execution remains pending because this workspace has no local PostgreSQL runtime and the migration has not been applied to hosted Supabase.
- Still to build: a deduplicated non-login person directory, multi-unit volunteer assignments, skills/interests/availability, onboarding/training, HR-only private contact controls, progress trends, and Google OAuth/Calendar/Drive integration.
- Apply pending meetings, Phase 2-5, and Phase 6 migrations in timestamp order to hosted Supabase. Then rerun `supabase/seed.sql` to add the named subcommittees and role definitions; the seed is safe to rerun.
- Run Phase 1-6 pgTAP suites against hosted Supabase, complete signed-in smoke tests, and remove only the temporary test users after verification.

## Phase 7 - volunteer pool HR

- Implemented in code: HR-first volunteer directory with skills, interests, availability, onboarding, contact preferences, profile updates, and multi-unit assignments. Volunteers do not need Supabase accounts.
- Access rule: Executive Committee HR roles can maintain the full pool. Unit people managers can maintain their own volunteers and people assigned to their unit. Ordinary members cannot read the HR roster.
- Added migration: `20261222073430_volunteer_pool_hr.sql`; apply it after Phase 6.
- Added pgTAP coverage: `supabase/tests/phase7_volunteer_pool_test.sql` for unit scope, executive assignment, onboarding fields, and coordinator access.
- Remaining HR work: CSV import and deduplication review, a shared person record linking volunteer and committee membership, dated role/term history, training records, and service reminders.

## Phase 8 - Google Workspace link foundation

- Implemented in code: each organizational unit can keep its Google Drive folder URL; each committee meeting can link to its Google Calendar event. Meeting managers can attach or replace links, and members can open linked resources from the organization and meeting views.
- Security: folder-link writes use a narrow `SECURITY DEFINER` RPC that verifies unit or executive meeting-management permission. Calendar links are protected by existing meeting RLS. Both paths accept only the expected Google hostnames.
- Added migration: `20261222080000_google_workspace_links.sql`; apply it after Phase 7, then rerun `supabase/seed.sql` to carry meeting-management permission to executive officers and faculty/department coordinators.
- Added pgTAP coverage: `supabase/tests/phase8_google_workspace_links_test.sql`.
- Verification passed: `npm test` (5 tests), `npm run lint` (no warnings), `npm run typecheck`, `npm run build`, and production route smoke (organization, meetings, volunteers, and committee progress all signal a 307 redirect to `/login` without a session). Hosted SQL tests and signed-in Supabase smoke remain pending because this session has no hosted SQL Editor or database-write credential.
- OAuth and automatic sync are not enabled. The connected Google account is not `exmo2027@gmail.com`; reconnect the intended account before choosing calendar scope, creating OAuth credentials, or enabling API sync.

## Phase 9 - volunteer training and onboarding follow-through

- Implemented in code: assign training/orientation records to volunteers with assignment and due dates, status, completion date, notes, and an optional Google Drive evidence link. The directory shows overdue training and allows authorized HR coordinators to update records.
- Security: training is visible to the volunteer's home unit people managers, active cross-unit people managers, and executive HR. The volunteer and event identity are immutable; database checks require a completion date for completed records, retain the record if a volunteer profile is removed, and audit inserts/updates.
- Added migration: `20261222083000_volunteer_training_records.sql`; apply it after Phase 8.
- Added pgTAP coverage: `supabase/tests/phase9_volunteer_training_test.sql`.
- Verification: `npm test` (5 tests), lint, TypeScript, production build, and unauthenticated route smoke pass. pgTAP remains authored but unexecuted until the hosted migration is applied and an authenticated SQL test session is available.
