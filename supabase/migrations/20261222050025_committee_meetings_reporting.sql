-- Committee and subcommittee meeting reports.
update public.roles
set permissions = permissions || '["meetings.manage","meetings.read"]'::jsonb
where name in ('Chairperson','Vice Chairperson');
update public.roles
set permissions = permissions || '["meetings.manage","meetings.read"]'::jsonb
where name = 'Committee Head';
update public.roles
set permissions = permissions || '["meetings.read"]'::jsonb
where name = 'Committee Member';

create table public.committee_meetings (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  meeting_type text not null default 'regular'
    check (meeting_type in ('regular','special','planning','review','other')),
  meeting_at timestamptz not null,
  meeting_timezone text not null default 'Asia/Colombo'
    check (char_length(meeting_timezone) between 3 and 80),
  location text not null default '' check (char_length(location) <= 240),
  summary text not null default '' check (char_length(summary) <= 12000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id, event_edition_id)
    references public.organizational_units(id, event_edition_id) on delete cascade
);
create index committee_meetings_unit_date_idx
  on public.committee_meetings (organizational_unit_id, meeting_at desc);
create index committee_meetings_event_date_idx
  on public.committee_meetings (event_edition_id, meeting_at desc);

create table public.meeting_discussion_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.committee_meetings(id) on delete cascade,
  sort_order integer not null default 0 check (sort_order >= 0),
  topic text not null check (char_length(btrim(topic)) between 2 and 180),
  discussion text not null default '' check (char_length(discussion) <= 6000),
  decision text not null default '' check (char_length(decision) <= 4000),
  created_at timestamptz not null default now()
);
create index meeting_discussion_items_order_idx
  on public.meeting_discussion_items (meeting_id, sort_order, created_at);

create table public.meeting_attendance (
  meeting_id uuid not null references public.committee_meetings(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  attendance_status text not null default 'present'
    check (attendance_status in ('present','late','excused','absent')),
  notes text not null default '' check (char_length(notes) <= 1000),
  recorded_at timestamptz not null default now(),
  primary key (meeting_id, membership_id)
);

create table public.meeting_action_items (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.committee_meetings(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text not null default '' check (char_length(description) <= 4000),
  assigned_membership_id uuid references public.memberships(id) on delete set null,
  due_on date,
  status text not null default 'open' check (status in ('open','in_progress','done','blocked')),
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'done') = (completed_at is not null))
);
create index meeting_action_items_meeting_idx
  on public.meeting_action_items (meeting_id, status, due_on);
create index meeting_action_items_assignee_idx
  on public.meeting_action_items (assigned_membership_id, status) where assigned_membership_id is not null;

create table public.meeting_drive_links (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.committee_meetings(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  link_type text not null default 'document'
    check (link_type in ('agenda','minutes','presentation','attendance','folder','document','other')),
  url text not null check (url ~* '^https://(drive|docs)\.google\.com/'),
  notes text not null default '' check (char_length(notes) <= 1000),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index meeting_drive_links_meeting_idx on public.meeting_drive_links (meeting_id, created_at desc);

alter table public.committee_meetings enable row level security;
alter table public.meeting_discussion_items enable row level security;
alter table public.meeting_attendance enable row level security;
alter table public.meeting_action_items enable row level security;
alter table public.meeting_drive_links enable row level security;

revoke all on table public.committee_meetings, public.meeting_discussion_items,
  public.meeting_attendance, public.meeting_action_items, public.meeting_drive_links
  from anon, authenticated;
grant select on public.committee_meetings, public.meeting_discussion_items,
  public.meeting_attendance, public.meeting_action_items, public.meeting_drive_links
  to authenticated;
grant insert, update, delete on public.committee_meetings to authenticated;
grant insert, update, delete on public.meeting_discussion_items,
  public.meeting_attendance, public.meeting_action_items, public.meeting_drive_links
  to authenticated;

create policy "unit members read committee meetings" on public.committee_meetings
  for select to authenticated using (
    app_private.is_unit_member(organizational_unit_id)
    or app_private.has_event_permission(event_edition_id, 'meetings.read')
  );
create policy "meeting managers create committee meetings" on public.committee_meetings
  for insert to authenticated with check (
    app_private.has_unit_permission(organizational_unit_id, 'meetings.manage')
    or app_private.has_event_permission(event_edition_id, 'meetings.manage')
  );
create policy "meeting managers update committee meetings" on public.committee_meetings
  for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id, 'meetings.manage')
    or app_private.has_event_permission(event_edition_id, 'meetings.manage'))
  with check (app_private.has_unit_permission(organizational_unit_id, 'meetings.manage')
    or app_private.has_event_permission(event_edition_id, 'meetings.manage'));
create policy "meeting managers delete committee meetings" on public.committee_meetings
  for delete to authenticated using (
    app_private.has_unit_permission(organizational_unit_id, 'meetings.manage')
    or app_private.has_event_permission(event_edition_id, 'meetings.manage')
  );

create policy "unit members read meeting discussion" on public.meeting_discussion_items
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));
create policy "meeting managers add discussion" on public.meeting_discussion_items
  for insert to authenticated with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers update discussion" on public.meeting_discussion_items
  for update to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  )) with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers delete discussion" on public.meeting_discussion_items
  for delete to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));

create policy "unit members read meeting attendance" on public.meeting_attendance
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));
create policy "meeting managers record attendance" on public.meeting_attendance
  for insert to authenticated with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers update attendance" on public.meeting_attendance
  for update to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  )) with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers remove attendance" on public.meeting_attendance
  for delete to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));

create policy "unit members read meeting actions" on public.meeting_action_items
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));
create policy "meeting managers create meeting actions" on public.meeting_action_items
  for insert to authenticated with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "assignees and meeting managers update meeting actions" on public.meeting_action_items
  for update to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage')
        or exists (select 1 from public.memberships assignee
          where assignee.id = assigned_membership_id
            and assignee.organizational_unit_id = meeting.organizational_unit_id
            and assignee.user_id = (select auth.uid()) and assignee.is_active
            and (assignee.ends_at is null or assignee.ends_at > now())))
  )) with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage')
        or exists (select 1 from public.memberships assignee
          where assignee.id = assigned_membership_id
            and assignee.organizational_unit_id = meeting.organizational_unit_id
            and assignee.user_id = (select auth.uid()) and assignee.is_active
            and (assignee.ends_at is null or assignee.ends_at > now())))
  ));
create policy "meeting managers delete meeting actions" on public.meeting_action_items
  for delete to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));

create policy "unit members read meeting drive links" on public.meeting_drive_links
  for select to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.is_unit_member(meeting.organizational_unit_id)
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.read'))
  ));
create policy "meeting managers add drive links" on public.meeting_drive_links
  for insert to authenticated with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers update drive links" on public.meeting_drive_links
  for update to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  )) with check (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));
create policy "meeting managers delete drive links" on public.meeting_drive_links
  for delete to authenticated using (exists (
    select 1 from public.committee_meetings meeting where meeting.id = meeting_id
      and (app_private.has_unit_permission(meeting.organizational_unit_id, 'meetings.manage')
        or app_private.has_event_permission(meeting.event_edition_id, 'meetings.manage'))
  ));

create or replace function app_private.validate_meeting_membership_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_membership uuid; meeting_event uuid; meeting_unit uuid; membership_event uuid; membership_unit uuid; membership_active boolean; membership_ends_at timestamptz;
begin
  if tg_table_name = 'meeting_attendance' then
    target_membership := new.membership_id;
  else
    target_membership := new.assigned_membership_id;
  end if;
  if target_membership is null then return new; end if;
  select event_edition_id, organizational_unit_id into meeting_event, meeting_unit
    from public.committee_meetings where id = new.meeting_id;
  select event_edition_id, organizational_unit_id, is_active, ends_at into membership_event, membership_unit, membership_active, membership_ends_at
    from public.memberships where id = target_membership;
  if meeting_event is null or membership_event is distinct from meeting_event
     or membership_unit is distinct from meeting_unit or not coalesce(membership_active,false)
     or (membership_ends_at is not null and membership_ends_at <= now()) then
    raise exception 'Meeting attendees and action owners must be active members of the meeting unit' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_meeting_membership_scope() from public, anon, authenticated;
create trigger validate_meeting_attendance_scope
  before insert or update on public.meeting_attendance
  for each row execute function app_private.validate_meeting_membership_scope();
create trigger validate_meeting_action_scope
  before insert or update on public.meeting_action_items
  for each row execute function app_private.validate_meeting_membership_scope();

create or replace function app_private.guard_meeting_action_update()
returns trigger language plpgsql security definer set search_path = '' as $$
declare meeting_event uuid; meeting_unit uuid;
begin
  if pg_trigger_depth() > 1 then return new; end if;
  select event_edition_id, organizational_unit_id into meeting_event, meeting_unit
    from public.committee_meetings where id = old.meeting_id;
  if app_private.has_unit_permission(meeting_unit, 'meetings.manage')
     or app_private.has_event_permission(meeting_event, 'meetings.manage') then
    return new;
  end if;
  if old.assigned_membership_id is not null
     and exists (select 1 from public.memberships membership
       where membership.id = old.assigned_membership_id
         and membership.user_id = (select auth.uid()) and membership.is_active
         and (membership.ends_at is null or membership.ends_at > now()))
     and (to_jsonb(new) - array['status','completed_at','updated_at'])
       is not distinct from (to_jsonb(old) - array['status','completed_at','updated_at']) then
    return new;
  end if;
  raise exception 'Only the assigned member or a meeting manager can update this action' using errcode = '42501';
end;
$$;
revoke all on function app_private.guard_meeting_action_update() from public, anon, authenticated;
create trigger guard_meeting_action_update_before_write
  before update on public.meeting_action_items
  for each row execute function app_private.guard_meeting_action_update();

create trigger audit_committee_meeting_changes
  after insert or update or delete on public.committee_meetings
  for each row execute function app_private.audit_scoped_row_change('meeting');
