# EXMO One — HR-first product roadmap

EXMO One is an organization and people management system first. Its core job is to make a large volunteer organization legible: who is responsible for what, where people belong, how teams are progressing, and what was agreed in committee meetings.

## Organization model

- Executive Committee: Chairperson, Vice Chairperson, and Executive Officers.
- Main committees: Marketing, Finance, Public Relations, and Programme & Logistics.
- Marketing subcommittees: Design, Publicity, Editorial, and Media Production.
- Finance subcommittees: Budget Management, Sponsorship Outreach, and Compliance.
- Public Relations subcommittees: School Outreach, Industry & Public Outreach, and Alumni Relations.
- Programme & Logistics subcommittees: Technical, Events, Exhibit, Day Programme, Logistics & Operations, and Decorations.
- Main committees also have Committee Heads, Assistant Heads, and ECRs. Programme & Logistics has separate Programme and Logistics Heads and Assistant Heads.
- Every subcommittee has a Lead, Assistant Lead, and Members.
- Faculties and departments are additional units. Their names and coordinators stay editable because the supplied chart does not list them.

## Delivery phases

### 6A — Organization and roles

Represent the supplied chart with nested units and reusable role assignments. Keep ECRs and officers as roles so people can hold more than one responsibility. Add faculties and departments as units when their coordinators provide the exact names. The seed now creates the supplied committee and subcommittee tree idempotently and includes the chart's role types.

### 6B — People and volunteer pool

Build one deduplicated person directory that can represent committee members, coordinators, ECRs, and volunteers without requiring every person to have a Supabase login. Support multiple active assignments, role and term history, skills, interests, availability, onboarding, training, and communication preferences. Add CSV import with preview, duplicate detection, and an audit trail.

Keep private contact and emergency details visible only to designated HR administrators and the person's responsible coordinator. Committee dashboards should show team-level capacity and engagement, not expose the volunteer roster or rank individuals.

The volunteer pool now stores skills, interests, available days, availability notes, onboarding status, and contact preference. A volunteer can be assigned to more than one unit, and the receiving unit's people manager becomes an authorized coordinator for that profile. A Supabase login is not required. Training assignments, due dates, completion, and Google Drive evidence are now tracked. Bulk import, term history across event editions, and a shared directory that also links committee memberships are still future work.

### 6C — Committee progress and accountability

Give committee heads a shared overview of the four main committees. Use clearly defined, capacity-aware measures: milestone completion, overdue work rate, unresolved blockers, freshness of weekly reports, meeting actions closed, and volunteer engagement. Show trends and context beside any comparison. Do not rank teams by raw task or volunteer counts, and do not create individual leaderboards.

Allow each committee to keep detailed work private to its membership while publishing the same safe summary fields to the shared committee view. Keep metric definitions visible and retain changes to submitted updates in the audit history.

The first scorecard slice is implemented in `/departments`: committee heads and executive officers get aggregate membership, volunteer pool, task completion, overdue/blocked task, request, and report-freshness measures. The summary endpoint does not return names, contacts, task titles, or report narratives. Full trend history and richer capacity-normalized measures remain future work.

### 6D — Meetings and Google Workspace

Treat the app as the structured record for meeting purpose, agenda, attendance, discussion summaries, decisions, actions, owners, and due dates. Keep Google Drive as the document store and Calendar as the calendar. A meeting can link its committee folder and supporting Docs without copying files into the app.

Recommended integration sequence:

1. Connect the correct `exmo2027@gmail.com` account through Google OAuth. Do not collect or store its password.
2. Start with links and manual event attachment: map each committee to its Drive folder and attach existing Calendar events to app meeting records.
3. Make the app authoritative for agenda, discussion, decisions, and actions. Let Google Calendar own meeting time, location, and invitations. Keep Google Drive authoritative for full documents. Store Calendar event IDs and ETags so retries are safe and conflicting edits are visible.
4. Use Drive Picker and the narrow `drive.file` scope so an administrator selects only EXMO folders and files. Use `calendar.events.owned` when the EXMO account owns the dedicated calendar; request broader event scope only if the actual sharing setup requires it.
5. Keep OAuth refresh tokens encrypted on the server. If Google's external OAuth consent screen stays in Testing, its refresh tokens expire after seven days, so publish and verify the consent configuration before relying on automatic sync. Use on-demand synchronization compatible with Vercel serverless functions; do not depend on a continuously running worker.

The account connector currently available to this workspace is `gishanchamith77@gmail.com`, not `exmo2027@gmail.com`. It cannot confirm the committee folders or calendars for the account you intend to use. Reconnect the Google Drive and Calendar integrations with the EXMO account before configuration or live sync.

The first integration slice is now implemented: organization units can store their Google Drive folder URL, meeting reports can store a Google Calendar event URL, and committee meeting managers can add or replace those links. The app keeps the meeting record and Google documents/events separate. It does not yet call the Google APIs or sync changes automatically.

### 6E — Finish and harden the HR workflows

Add role-aware views, assignment and term handover, lightweight reminders, accessible mobile workflows, exports for authorized HR admins, retention rules, and end-to-end tests against the hosted Supabase project. Keep the budget ledger external and retain only links or status references here.

## Lower-priority modules

Exhibitor intake, venue and resource inventories, live incident response, shift handovers, and post-event closeout are already present in the codebase. Keep them available as supporting modules, but move them out of the primary navigation until the HR, reporting, and meeting workflows are complete. Do not remove their records or migrations.

## Operating principles

- Keep one person record across committees and terms; treat unit membership and role assignments as time-bounded relationships.
- Use unit-scoped access for day-to-day work and a small, explicit HR administrator group for sensitive records.
- Share committee progress measures while keeping volunteer contact details and personal circumstances private.
- Make every comparison explainable, normalized for team size, and focused on shared delivery rather than individual competition.
- Give every meeting action one owner and a due date; surface actions that are late or waiting on another committee.
- Keep Google Drive links tied to the right organizational unit so documents remain in the committee folders already used by EXMO.
