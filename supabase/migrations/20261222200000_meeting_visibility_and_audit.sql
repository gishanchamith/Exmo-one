begin;

alter table public.committee_meetings
  add column if not exists updated_by uuid references public.profiles(id) on delete set null;

-- Retain any old attendance-sheet links as general Drive documents.
update public.meeting_drive_links set link_type = 'document' where link_type = 'attendance';
alter table public.meeting_drive_links drop constraint if exists meeting_drive_links_link_type_check;
alter table public.meeting_drive_links add constraint meeting_drive_links_link_type_check
  check (link_type in ('agenda','minutes','presentation','folder','document','other'));

create or replace function app_private.maintain_committee_meeting_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then
      new.created_by := (select auth.uid());
      new.updated_by := null;
    end if;
    return new;
  end if;

  if (select auth.uid()) is not null then
    new.created_by := old.created_by;
    new.updated_by := (select auth.uid());
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function app_private.maintain_committee_meeting_audit() from public, anon, authenticated;
drop trigger if exists maintain_committee_meeting_audit on public.committee_meetings;
create trigger maintain_committee_meeting_audit
  before insert or update on public.committee_meetings
  for each row execute function app_private.maintain_committee_meeting_audit();

create or replace function app_private.touch_meeting_after_child_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.committee_meetings set updated_at = now() where id = old.meeting_id;
    return old;
  elsif tg_op = 'INSERT' then
    update public.committee_meetings set updated_at = now() where id = new.meeting_id;
    return new;
  end if;

  if old.meeting_id is distinct from new.meeting_id then
    update public.committee_meetings set updated_at = now() where id = old.meeting_id;
  end if;
  update public.committee_meetings set updated_at = now() where id = new.meeting_id;
  return new;
end;
$$;
revoke all on function app_private.touch_meeting_after_child_change() from public, anon, authenticated;

drop trigger if exists touch_meeting_after_discussion_change on public.meeting_discussion_items;
create trigger touch_meeting_after_discussion_change
  after insert or update or delete on public.meeting_discussion_items
  for each row execute function app_private.touch_meeting_after_child_change();
drop trigger if exists touch_meeting_after_action_change on public.meeting_action_items;
create trigger touch_meeting_after_action_change
  after insert or update or delete on public.meeting_action_items
  for each row execute function app_private.touch_meeting_after_child_change();
drop trigger if exists touch_meeting_after_drive_link_change on public.meeting_drive_links;
create trigger touch_meeting_after_drive_link_change
  after insert or update or delete on public.meeting_drive_links
  for each row execute function app_private.touch_meeting_after_child_change();

-- Every signed-in EXMO account can read reports, discussions, actions, and links.
-- Meeting writes remain limited to existing manager/assignee policies.
drop policy if exists "unit members read committee meetings" on public.committee_meetings;
drop policy if exists "all signed-in users read committee meetings" on public.committee_meetings;
create policy "all signed-in users read committee meetings" on public.committee_meetings
  for select to authenticated using ((select auth.uid()) is not null);

drop policy if exists "unit members read meeting discussion" on public.meeting_discussion_items;
drop policy if exists "all signed-in users read meeting discussion" on public.meeting_discussion_items;
create policy "all signed-in users read meeting discussion" on public.meeting_discussion_items
  for select to authenticated using ((select auth.uid()) is not null);

drop policy if exists "unit members read meeting actions" on public.meeting_action_items;
drop policy if exists "all signed-in users read meeting actions" on public.meeting_action_items;
create policy "all signed-in users read meeting actions" on public.meeting_action_items
  for select to authenticated using ((select auth.uid()) is not null);

drop policy if exists "unit members read meeting drive links" on public.meeting_drive_links;
drop policy if exists "all signed-in users read meeting drive links" on public.meeting_drive_links;
create policy "all signed-in users read meeting drive links" on public.meeting_drive_links
  for select to authenticated using ((select auth.uid()) is not null);

-- Attendance is no longer an app feature. Keep old rows for historical records,
-- but remove API access so no new attendance can be read or written by clients.
drop policy if exists "unit members read meeting attendance" on public.meeting_attendance;
drop policy if exists "meeting managers record attendance" on public.meeting_attendance;
drop policy if exists "meeting managers update attendance" on public.meeting_attendance;
drop policy if exists "meeting managers remove attendance" on public.meeting_attendance;
revoke all on table public.meeting_attendance from public, anon, authenticated;

create or replace function public.get_committee_meeting_audit(meeting_ids uuid[])
returns table (
  meeting_id uuid,
  organizational_unit_id uuid,
  unit_name text,
  unit_type text,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    meeting.id,
    meeting.organizational_unit_id,
    unit.name,
    unit.unit_type,
    meeting.created_by,
    creator.full_name,
    meeting.updated_by,
    editor.full_name,
    meeting.created_at,
    meeting.updated_at
  from public.committee_meetings meeting
  join public.organizational_units unit on unit.id = meeting.organizational_unit_id
  left join public.profiles creator on creator.id = meeting.created_by
  left join public.profiles editor on editor.id = meeting.updated_by
  where (select auth.uid()) is not null
    and meeting.id = any(coalesce(meeting_ids, array[]::uuid[]));
$$;
revoke all on function public.get_committee_meeting_audit(uuid[]) from public, anon;
grant execute on function public.get_committee_meeting_audit(uuid[]) to authenticated;

commit;
