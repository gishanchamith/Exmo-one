# EXMO One architecture

## Platform decisions

- **Web application:** Next.js App Router, React, TypeScript, and Node.js route handlers/server actions.
- **Database and authentication:** Supabase managed PostgreSQL and Supabase Auth. The browser uses the publishable key; privileged keys stay server-only.
- **Authorization:** application-level scope checks backed by PostgreSQL row-level security (RLS). Membership and permission data lives in the database, not user-editable Auth metadata.
- **Deployment:** Vercel Hobby for eligible personal/non-commercial use and Supabase Free for database/Auth during development and pilot use. Confirm Vercel's Hobby terms fit the university event's use before deploying there.
- **Architecture:** modular monolith. No separate API server, Redis, or always-running worker is required for the initial phase.

## Free-tier operating constraints

Docker is only needed to run the local Supabase emulator and pgTAP suite. A hosted Vercel + Supabase deployment uses Vercel's managed runtime and Supabase's hosted Postgres/Auth directly.

Vercel Hobby is limited to personal, non-commercial use and has monthly usage caps. Supabase Free includes 500 MB per database and 5 GB egress, can pause after a week of low activity, and does not include automatic backups. These tiers can host a small pilot that accepts those limits; they do not provide guaranteed event-day availability or a production recovery service. Confirm plan eligibility and arrange backups, monitoring, and recovery before relying on the system for a live event.

Avoid long-lived database connections from Vercel functions. Use Supabase's HTTP/Data API client from request-scoped server code, and use a direct pooled connection only for migrations or tooling when configured.

## Implemented workflow boundaries

The implemented code covers authentication, profiles, event editions, dynamic organizational units, memberships and roles, projects, milestones, tasks, committee/subcommittee meeting reports, cross-unit requests, approvals, risks, weekly reports, event preparation, exhibitors, programme/space planning, resource reservations, volunteer shifts, sponsor deliverables, budget references, incident response, announcements, readiness, handovers, emergency fallback, post-event closeout, lessons learned, search, and CSV exports.

Closeout reports use a draft/submitted/reviewed workflow. Event archival is a Chairperson action and requires an approved closeout, no open incidents, and no pending handovers. Archived records remain readable and database triggers reject later writes, including writes to related rows that do not carry an event id directly. Exports require an explicit role permission, remain constrained by RLS, use a fixed column allowlist, and are limited to 2,000 rows.

All current writes use validated Next.js server actions and are constrained again by PostgreSQL RLS, checks, foreign keys, exclusion constraints, and triggers. Exhibitor, volunteer, and sponsor contact records use restricted read policies. Resource values, shift counts, and schedule collisions are enforced in PostgreSQL to handle concurrent requests.
## Security model

Event-wide permissions require a role assigned within an Executive Committee membership. Committee-head, coordinator, and subcommittee permissions remain unit-scoped. The committee progress RPC returns only aggregate counts to committee heads and executive officers; volunteer contact rows continue to follow unit-scoped RLS.

Google Workspace link foundation: organizational units store a Drive folder URL, and committee meetings store a Calendar event URL. Drive link changes go through a narrow `SECURITY DEFINER` RPC checked against unit or executive meeting-management permission; event link writes use committee meeting RLS. The app stores no Google password and does not yet request OAuth tokens or sync Calendar/Drive data.

Every event-scoped record is tied to an event edition. Organizational permissions are derived from explicit memberships/role assignments and checked by private-schema database helpers. RLS distinguishes unit-scoped members from event-wide roles. Task writes require task-management permission or ownership; owner/reviewer assignments must be active members of the unit. Platform administration does not implicitly grant event approval authority. Audit rows are append-only for ordinary application users.

## Initial entity map

`auth.users` → `profiles` → `memberships` → `organizational_units` (self-referencing parent) and `roles` → `role_assignments`.

`event_editions` → `projects` → `milestones` → `tasks`; tasks may have parent tasks and dependency edges. `event_editions` → `organizational_units` → `committee_meetings` → discussion items, attendance, action items, and Google Drive links. `notifications` and `audit_logs` are event-scoped. Circular organization and task-dependency edges are rejected by transactional server operations and database constraints/triggers where appropriate.

## Deployment notes

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in Vercel. Never expose the Supabase secret/service-role key to browser code. Apply SQL migrations through the Supabase CLI or SQL editor, review RLS policies before enabling client access, and configure allowed redirect URLs in Supabase Auth.

## References

- [Supabase SSR authentication](https://supabase.com/docs/guides/auth/server-side)
- [Vercel function limits](https://vercel.com/docs/functions/limitations)
- [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)
- [Supabase free-project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
