-- Let a unit lead review reports for its own unit and descendants.
-- Writes continue to use the existing meetings.manage policies.
begin;

drop policy if exists "unit members read committee meetings" on public.committee_meetings;
create policy "unit members read committee meetings" on public.committee_meetings
  for select to authenticated using (
    app_private.is_unit_member(organizational_unit_id)
    or app_private.has_unit_permission(organizational_unit_id, 'meetings.read')
    or app_private.has_unit_permission(organizational_unit_id, 'meetings.manage')
    or app_private.has_event_permission(event_edition_id, 'meetings.read')
  );

drop policy if exists "unit members read meeting discussion" on public.meeting_discussion_items;
create policy "unit members read meeting discussion" on public.meeting_discussion_items
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting
    where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.read')
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));

drop policy if exists "unit members read meeting attendance" on public.meeting_attendance;
create policy "unit members read meeting attendance" on public.meeting_attendance
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting
    where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.read')
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));

drop policy if exists "unit members read meeting actions" on public.meeting_action_items;
create policy "unit members read meeting actions" on public.meeting_action_items
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting
    where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.read')
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));

drop policy if exists "unit members read meeting drive links" on public.meeting_drive_links;
create policy "unit members read meeting drive links" on public.meeting_drive_links
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting
    where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.read')
        or app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));

commit;
