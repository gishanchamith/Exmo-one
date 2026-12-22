-- Phase 5: post-event closeout, lessons, search/export permissions, and safe archival.
update public.roles existing_role
set permissions = (
  select coalesce(jsonb_agg(permission order by permission), '[]'::jsonb)
  from (
    select distinct value as permission
    from jsonb_array_elements_text(existing_role.permissions ||
      case existing_role.name
        when 'Chairperson' then '["post_event.manage","post_event.review","exports.read","event.archive"]'::jsonb
        when 'Vice Chairperson' then '["post_event.manage","post_event.review","exports.read"]'::jsonb
        else '["post_event.contribute","exports.read"]'::jsonb
      end) as permission_values(value)
  ) unique_permissions
)
where existing_role.name in ('Chairperson','Vice Chairperson','Committee Head','Departmental Coordinator');

create or replace function public.health_check()
returns boolean language sql immutable set search_path = '' as $$
  select true;
$$;
revoke all on function public.health_check() from public,anon,authenticated;
grant execute on function public.health_check() to anon,authenticated;

alter table public.event_editions
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles(id) on delete set null;
update public.event_editions
  set phase='archived',is_archived=true,archived_at=coalesce(archived_at,updated_at)
  where is_archived or phase='archived';
do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname='event_archive_fields_consistent'
      and conrelid='public.event_editions'::regclass
  ) then
    alter table public.event_editions
      add constraint event_archive_fields_consistent check (
        (is_archived = (phase = 'archived'))
        and (is_archived = (archived_at is not null))
      );
  end if;
end $$;
create index if not exists event_editions_archived_by_idx on public.event_editions(archived_by) where archived_by is not null;

create table if not exists public.post_event_reports (
  event_edition_id uuid primary key references public.event_editions(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','submitted','approved','changes_requested')),
  attendance_count integer check (attendance_count is null or attendance_count >= 0),
  outcomes_summary text not null default '' check (char_length(outcomes_summary) <= 12000),
  achievements text not null default '' check (char_length(achievements) <= 12000),
  lessons text not null default '' check (char_length(lessons) <= 12000),
  recommendations text not null default '' check (char_length(recommendations) <= 12000),
  drive_folder_url text check (drive_folder_url is null or drive_folder_url ~* '^https://(drive|docs)\.google\.com/'),
  prepared_by uuid not null references public.profiles(id) on delete restrict,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'draft') = (submitted_at is null)),
  check ((status in ('approved','changes_requested')) = (reviewed_at is not null))
);
create index if not exists post_event_reports_status_idx on public.post_event_reports(status, updated_at desc);
create index if not exists post_event_reports_prepared_by_idx on public.post_event_reports(prepared_by);
create index if not exists post_event_reports_reviewed_by_idx on public.post_event_reports(reviewed_by) where reviewed_by is not null;

create table if not exists public.event_lessons (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete restrict,
  organizational_unit_id uuid not null,
  category text not null default 'other' check (category in ('planning','communication','people','venue','safety','programme','resources','sponsors','other')),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  what_worked text not null default '' check (char_length(what_worked) <= 6000),
  challenge text not null default '' check (char_length(challenge) <= 6000),
  recommendation text not null default '' check (char_length(recommendation) <= 6000),
  drive_url text check (drive_url is null or drive_url ~* '^https://(drive|docs)\.google\.com/'),
  visibility text not null default 'unit' check (visibility in ('unit','event')),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id)
    references public.organizational_units(id,event_edition_id) on delete restrict
);
create index if not exists event_lessons_scope_idx on public.event_lessons(event_edition_id,organizational_unit_id,created_at desc);
create index if not exists event_lessons_created_by_idx on public.event_lessons(created_by);

alter table public.post_event_reports enable row level security;
alter table public.event_lessons enable row level security;
revoke all on table public.post_event_reports,public.event_lessons from anon,authenticated;
grant select on public.post_event_reports,public.event_lessons to authenticated;
grant insert,update on public.post_event_reports,public.event_lessons to authenticated;

drop policy if exists "event members read post event reports" on public.post_event_reports;
create policy "event members read post event reports" on public.post_event_reports
  for select to authenticated using (app_private.is_event_member(event_edition_id));
drop policy if exists "event leads prepare closeout reports" on public.post_event_reports;
create policy "event leads prepare closeout reports" on public.post_event_reports
  for insert to authenticated with check (
    prepared_by=(select auth.uid()) and app_private.has_event_permission(event_edition_id,'post_event.manage')
  );
drop policy if exists "event leads update closeout reports" on public.post_event_reports;
create policy "event leads update closeout reports" on public.post_event_reports
  for update to authenticated
  using (app_private.has_event_permission(event_edition_id,'post_event.manage') or app_private.has_event_permission(event_edition_id,'post_event.review'))
  with check (app_private.has_event_permission(event_edition_id,'post_event.manage') or app_private.has_event_permission(event_edition_id,'post_event.review'));

drop policy if exists "unit members and event leads read lessons" on public.event_lessons;
create policy "unit members and event leads read lessons" on public.event_lessons
  for select to authenticated using (
    (visibility='event' and app_private.is_event_member(event_edition_id))
    or app_private.is_unit_member(organizational_unit_id)
    or app_private.has_event_permission(event_edition_id,'post_event.review')
  );
drop policy if exists "unit leads record event lessons" on public.event_lessons;
create policy "unit leads record event lessons" on public.event_lessons
  for insert to authenticated with check (
    created_by=(select auth.uid()) and
    (app_private.has_unit_permission(organizational_unit_id,'post_event.contribute')
      or app_private.has_event_permission(event_edition_id,'post_event.manage'))
  );
drop policy if exists "unit leads update event lessons" on public.event_lessons;
create policy "unit leads update event lessons" on public.event_lessons
  for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id,'post_event.contribute')
    or app_private.has_event_permission(event_edition_id,'post_event.manage'))
  with check (app_private.has_unit_permission(organizational_unit_id,'post_event.contribute')
    or app_private.has_event_permission(event_edition_id,'post_event.manage'));

create or replace function app_private.guard_post_event_report()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.status <> 'draft' or new.submitted_at is not null or new.reviewed_at is not null then
      raise exception 'Closeout reports must start as drafts' using errcode='23514';
    end if;
    return new;
  end if;
  if new.event_edition_id is distinct from old.event_edition_id or new.prepared_by is distinct from old.prepared_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Closeout report identity is immutable' using errcode='23514';
  end if;
  if old.status='approved' then
    raise exception 'Approved closeout reports are immutable' using errcode='23514';
  end if;
  if old.status in ('submitted','approved','changes_requested') and
     (new.attendance_count is distinct from old.attendance_count or new.outcomes_summary is distinct from old.outcomes_summary
      or new.achievements is distinct from old.achievements or new.lessons is distinct from old.lessons
      or new.recommendations is distinct from old.recommendations or new.drive_folder_url is distinct from old.drive_folder_url) then
    raise exception 'Submitted closeout content must be returned for editing first' using errcode='23514';
  end if;
  if new.status=old.status and
     (new.submitted_at is distinct from old.submitted_at or new.reviewed_by is distinct from old.reviewed_by
      or new.reviewed_at is distinct from old.reviewed_at or new.review_note is distinct from old.review_note) then
    raise exception 'Review timestamps and notes can only change with a valid status transition' using errcode='23514';
  end if;
  if old.status in ('draft','changes_requested') and new.status='submitted' then
    new.submitted_at:=now();
    new.reviewed_at:=null;
    new.reviewed_by:=null;
    new.review_note:='';
  elsif old.status='submitted' and new.status in ('approved','changes_requested') then
    if not app_private.has_event_permission(old.event_edition_id,'post_event.review')
       or new.reviewed_by is distinct from (select auth.uid()) then
      raise exception 'A closeout reviewer must record the decision' using errcode='42501';
    end if;
    new.reviewed_at:=now();
  elsif old.status='changes_requested' and new.status='draft' then
    if not app_private.has_event_permission(old.event_edition_id,'post_event.manage') then
      raise exception 'Only closeout managers may revise this report' using errcode='42501';
    end if;
    new.submitted_at:=null;
    new.reviewed_at:=null;
    new.reviewed_by:=null;
    new.review_note:='';
  elsif old.status is distinct from new.status then
    raise exception 'Closeout report status transition is not allowed' using errcode='23514';
  end if;
  new.updated_at:=now();
  return new;
end;
$$;
revoke all on function app_private.guard_post_event_report() from public,anon,authenticated;
drop trigger if exists guard_post_event_report_before_write on public.post_event_reports;
create trigger guard_post_event_report_before_write before insert or update on public.post_event_reports
  for each row execute function app_private.guard_post_event_report();

create or replace function app_private.guard_event_lesson()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' and (new.event_edition_id is distinct from old.event_edition_id
      or new.organizational_unit_id is distinct from old.organizational_unit_id or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at) then
    raise exception 'Lesson scope and author are immutable' using errcode='23514';
  end if;
  new.updated_at:=now();
  return new;
end;
$$;
revoke all on function app_private.guard_event_lesson() from public,anon,authenticated;
drop trigger if exists guard_event_lesson_before_write on public.event_lessons;
create trigger guard_event_lesson_before_write before insert or update on public.event_lessons
  for each row execute function app_private.guard_event_lesson();

create or replace function app_private.event_id_for_archived_record(target_table text,row_data jsonb)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare target_event uuid;
begin
  if row_data is null then return null; end if;
  if row_data ? 'event_edition_id' and nullif(row_data->>'event_edition_id','') is not null then
    return (row_data->>'event_edition_id')::uuid;
  else
    case target_table
      when 'role_assignments' then select event_edition_id into target_event from public.memberships where id=(row_data->>'membership_id')::uuid;
      when 'task_dependencies' then select event_edition_id into target_event from public.tasks where id=(row_data->>'task_id')::uuid;
      when 'task_status_history' then select event_edition_id into target_event from public.tasks where id=(row_data->>'task_id')::uuid;
      when 'request_comments' then select event_edition_id into target_event from public.coordination_requests where id=(row_data->>'request_id')::uuid;
      when 'request_status_history' then select event_edition_id into target_event from public.coordination_requests where id=(row_data->>'request_id')::uuid;
      when 'request_approvals' then select request.event_edition_id into target_event from public.coordination_requests request where request.id=(row_data->>'request_id')::uuid;
      when 'meeting_discussion_items' then select event_edition_id into target_event from public.committee_meetings where id=(row_data->>'meeting_id')::uuid;
      when 'meeting_attendance' then select meeting.event_edition_id into target_event from public.committee_meetings meeting where meeting.id=(row_data->>'meeting_id')::uuid;
      when 'meeting_action_items' then select meeting.event_edition_id into target_event from public.committee_meetings meeting where meeting.id=(row_data->>'meeting_id')::uuid;
      when 'meeting_drive_links' then select event_edition_id into target_event from public.committee_meetings where id=(row_data->>'meeting_id')::uuid;
      when 'exhibitor_readiness_items' then select event_edition_id into target_event from public.exhibitors where id=(row_data->>'exhibitor_id')::uuid;
      when 'volunteer_shift_assignments' then select event_edition_id into target_event from public.volunteer_shifts where id=(row_data->>'shift_id')::uuid;
      when 'sponsor_deliverables' then select event_edition_id into target_event from public.sponsors where id=(row_data->>'sponsor_id')::uuid;
      when 'incident_updates' then select event_edition_id into target_event from public.operational_incidents where id=(row_data->>'incident_id')::uuid;
      else target_event:=null;
    end case;
  end if;
  return target_event;
end;
$$;
revoke all on function app_private.event_id_for_archived_record(text,jsonb) from public,anon,authenticated;

create or replace function app_private.reject_archived_event_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_event uuid; new_event uuid;
begin
  if tg_op <> 'INSERT' then old_event:=app_private.event_id_for_archived_record(tg_table_name,to_jsonb(old)); end if;
  if tg_op <> 'DELETE' then new_event:=app_private.event_id_for_archived_record(tg_table_name,to_jsonb(new)); end if;
  if (old_event is not null and exists(select 1 from public.event_editions where id=old_event and is_archived))
     or (new_event is not null and exists(select 1 from public.event_editions where id=new_event and is_archived)) then
    raise exception 'Archived event records are read only' using errcode='55000';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function app_private.reject_archived_event_mutation() from public,anon,authenticated;

do $$
declare t record; relname text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema='public' and column_name='event_edition_id'
      and table_name not in ('event_editions','audit_logs')
  loop
    if not exists (
      select 1 from pg_trigger trigger_row
      where trigger_row.tgrelid = to_regclass('public.'||t.table_name)
        and trigger_row.tgname = 'reject_archived_event_write'
        and not trigger_row.tgisinternal
    ) then
      execute format('create trigger reject_archived_event_write before insert or update or delete on public.%I for each row execute function app_private.reject_archived_event_mutation()',t.table_name);
    end if;
  end loop;
  foreach relname in array array[
    'role_assignments','task_dependencies','task_status_history','request_comments','request_status_history','request_approvals',
    'meeting_discussion_items','meeting_attendance','meeting_action_items','meeting_drive_links',
    'exhibitor_readiness_items','volunteer_shift_assignments','sponsor_deliverables'
  ] loop
    if to_regclass('public.'||relname) is not null then
      if not exists (
        select 1 from pg_trigger trigger_row
        where trigger_row.tgrelid = to_regclass('public.'||relname)
          and trigger_row.tgname = 'reject_archived_event_write'
          and not trigger_row.tgisinternal
      ) then
        execute format('create trigger reject_archived_event_write before insert or update or delete on public.%I for each row execute function app_private.reject_archived_event_mutation()',relname);
      end if;
    end if;
  end loop;
end;
$$;

create or replace function public.archive_event(target_event uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare current_phase public.event_phase; already_archived boolean;
begin
  if (select auth.uid()) is null or not app_private.has_event_permission(target_event,'event.archive') then
    raise exception 'Event archive permission is required' using errcode='42501';
  end if;
  select phase,is_archived into current_phase,already_archived
    from public.event_editions where id=target_event for update;
  if not found then raise exception 'Event edition not found' using errcode='P0002'; end if;
  if already_archived then raise exception 'Event edition is already archived' using errcode='55000'; end if;
  if current_phase not in ('execution','event_days','post_event') then
    raise exception 'Only an event in execution or post-event can be archived' using errcode='23514';
  end if;
  if not exists(select 1 from public.post_event_reports where event_edition_id=target_event and status='approved') then
    raise exception 'An approved closeout report is required before archival' using errcode='23514';
  end if;
  if exists(select 1 from public.operational_incidents where event_edition_id=target_event and status not in ('resolved','closed')) then
    raise exception 'Resolve or close all incidents before archival' using errcode='23514';
  end if;
  if exists(select 1 from public.operations_handovers where event_edition_id=target_event and status='pending') then
    raise exception 'Accept or cancel all pending handovers before archival' using errcode='23514';
  end if;
  update public.event_editions set phase='archived',is_archived=true,archived_at=now(),archived_by=(select auth.uid()),updated_at=now()
    where id=target_event;
  insert into public.audit_logs(event_edition_id,actor_id,entity_type,entity_id,action,new_state)
    values(target_event,(select auth.uid()),'event_edition',target_event::text,'archived',jsonb_build_object('phase','archived','archived_at',now()));
end;
$$;
revoke all on function public.archive_event(uuid) from public,anon;
grant execute on function public.archive_event(uuid) to authenticated;

drop policy if exists "event executive audit readers" on public.audit_logs;
drop policy if exists "event members read own and authorized audit activity" on public.audit_logs;
create policy "event members read own and authorized audit activity" on public.audit_logs
  for select to authenticated using (
    actor_id=(select auth.uid())
    or (event_edition_id is not null and app_private.has_event_permission(event_edition_id,'audit.read'))
  );

drop trigger if exists audit_post_event_reports on public.post_event_reports;
create trigger audit_post_event_reports after insert or update or delete on public.post_event_reports
  for each row execute function app_private.audit_scoped_row_change('post_event_report');
drop trigger if exists audit_event_lessons on public.event_lessons;
create trigger audit_event_lessons after insert or update or delete on public.event_lessons
  for each row execute function app_private.audit_scoped_row_change('event_lesson');

