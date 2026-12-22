-- Phase 4: live incidents, announcements, readiness, handovers, and emergency fallback.
update public.roles set permissions = permissions || '["operations.manage","incidents.manage","incidents.report","announcements.publish"]'::jsonb
where name in ('Chairperson','Vice Chairperson','Committee Head');
update public.roles set permissions = permissions || '["incidents.report"]'::jsonb
where name in ('Committee Member','Departmental OC Member','Departmental OC Head');

create table public.operational_incidents (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  reported_by uuid not null references public.profiles(id) on delete restrict,
  owner_membership_id uuid references public.memberships(id) on delete set null,
  incident_type text not null default 'other' check (incident_type in ('safety','medical','security','facility','technical','schedule','crowd','weather','other')),
  severity text not null default 'low' check (severity in ('low','moderate','high','critical')),
  status text not null default 'reported' check (status in ('reported','acknowledged','in_progress','escalated','resolved','closed')),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text not null check (char_length(btrim(description)) between 5 and 8000),
  response_notes text not null default '' check (char_length(response_notes) <= 5000),
  escalation_level smallint not null default 0 check (escalation_level between 0 and 5),
  occurred_at timestamptz not null default now(),
  reported_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check ((status in ('resolved','closed')) = (resolved_at is not null))
);
create index operational_incidents_open_idx on public.operational_incidents(event_edition_id,severity,reported_at desc) where status not in ('resolved','closed');
create index operational_incidents_space_idx on public.operational_incidents(venue_space_id,status) where venue_space_id is not null;

create table public.incident_updates (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  incident_id uuid not null,
  author_id uuid references public.profiles(id) on delete set null,
  update_type text not null default 'note' check (update_type in ('opened','note','status','escalation','handover','resolution')),
  message text not null check (char_length(btrim(message)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (incident_id,event_edition_id) references public.operational_incidents(id,event_edition_id) on delete cascade
);
create index incident_updates_timeline_idx on public.incident_updates(incident_id,created_at);

create table public.operational_announcements (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  priority text not null default 'info' check (priority in ('info','warning','urgent')),
  audience text not null default 'event' check (audience in ('event','unit')),
  status text not null default 'draft' check (status in ('draft','published','withdrawn')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (expires_at is null or expires_at > starts_at),
  check ((status='draft') = (published_at is null))
);
create index operational_announcements_live_idx on public.operational_announcements(event_edition_id,starts_at desc) where status='published';

create table public.operations_handovers (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  outgoing_membership_id uuid not null references public.memberships(id) on delete restrict,
  incoming_membership_id uuid not null references public.memberships(id) on delete restrict,
  handover_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending','accepted','cancelled')),
  open_incidents text not null default '' check (char_length(open_incidents) <= 3000),
  outstanding_tasks text not null default '' check (char_length(outstanding_tasks) <= 3000),
  supply_notes text not null default '' check (char_length(supply_notes) <= 2000),
  general_notes text not null default '' check (char_length(general_notes) <= 4000),
  accepted_by uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (outgoing_membership_id <> incoming_membership_id),
  check ((status='accepted') = (accepted_at is not null and accepted_by is not null))
);
create index operations_handovers_open_idx on public.operations_handovers(event_edition_id,status,handover_at desc);

create table public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  responsibility text not null check (char_length(btrim(responsibility)) between 2 and 180),
  phone text not null check (char_length(phone) between 3 and 60),
  email text not null default '' check (char_length(email) <= 320),
  availability text not null default 'event hours' check (char_length(availability) <= 160),
  notes text not null default '' check (char_length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict
);
create index emergency_contacts_event_idx on public.emergency_contacts(event_edition_id,is_active,organizational_unit_id);

create table public.offline_fallbacks (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  instructions text not null check (char_length(btrim(instructions)) between 1 and 6000),
  printed_location text not null default '' check (char_length(printed_location) <= 240),
  status text not null default 'draft' check (status in ('draft','active','retired')),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check ((reviewed_at is null) = (reviewed_by is null))
);
create index offline_fallbacks_event_idx on public.offline_fallbacks(event_edition_id,status,organizational_unit_id);

create table public.event_readiness_checks (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  category text not null check (category in ('venue','safety','technical','programme','exhibitors','volunteers','communications','other')),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  status text not null default 'not_started' check (status in ('not_started','in_progress','ready','blocked','not_applicable')),
  due_at timestamptz,
  notes text not null default '' check (char_length(notes) <= 3000),
  evidence_url text check (evidence_url is null or evidence_url ~* '^https://'),
  owner_membership_id uuid references public.memberships(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict
);
create index event_readiness_rollup_idx on public.event_readiness_checks(event_edition_id,status,due_at);

alter table public.operational_incidents enable row level security;
alter table public.incident_updates enable row level security;
alter table public.operational_announcements enable row level security;
alter table public.operations_handovers enable row level security;
alter table public.emergency_contacts enable row level security;
alter table public.offline_fallbacks enable row level security;
alter table public.event_readiness_checks enable row level security;
revoke all on table public.operational_incidents,public.incident_updates,public.operational_announcements,
  public.operations_handovers,public.emergency_contacts,public.offline_fallbacks,public.event_readiness_checks from anon,authenticated;
grant select on public.operational_incidents,public.incident_updates,public.operational_announcements,
  public.operations_handovers,public.emergency_contacts,public.offline_fallbacks,public.event_readiness_checks to authenticated;
grant insert,update on public.operational_incidents,public.incident_updates,public.operational_announcements,
  public.operations_handovers,public.emergency_contacts,public.offline_fallbacks,public.event_readiness_checks to authenticated;

create policy "event members read incidents" on public.operational_incidents for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "event members report incidents" on public.operational_incidents for insert to authenticated with check (reported_by=(select auth.uid()) and app_private.is_event_member(event_edition_id) and (app_private.has_unit_permission(organizational_unit_id,'incidents.report') or app_private.has_event_permission(event_edition_id,'incidents.report')));
create policy "operations managers update incidents" on public.operational_incidents for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "event members read incident updates" on public.incident_updates for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "event members add incident updates" on public.incident_updates for insert to authenticated with check (author_id=(select auth.uid()) and app_private.is_event_member(event_edition_id));

create policy "event members read published announcements" on public.operational_announcements for select to authenticated using (
  (status='published' and app_private.is_event_member(event_edition_id) and (audience='event' or app_private.is_unit_member(organizational_unit_id)))
  or app_private.has_unit_permission(organizational_unit_id,'announcements.publish')
  or app_private.has_event_permission(event_edition_id,'announcements.publish')
);
create policy "announcement managers create announcements" on public.operational_announcements for insert to authenticated with check (
  status='draft' and published_at is null and published_by is null and (
    app_private.has_event_permission(event_edition_id,'announcements.publish')
    or (audience='unit' and app_private.has_unit_permission(organizational_unit_id,'announcements.publish'))
  )
);
create policy "announcement managers update announcements" on public.operational_announcements for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id,'announcements.publish') or app_private.has_event_permission(event_edition_id,'announcements.publish'))
  with check (app_private.has_event_permission(event_edition_id,'announcements.publish') or (audience='unit' and app_private.has_unit_permission(organizational_unit_id,'announcements.publish')));

create policy "unit members read operational handovers" on public.operations_handovers for select to authenticated using (app_private.is_unit_member(organizational_unit_id) or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "unit leads create operational handovers" on public.operations_handovers for insert to authenticated with check (created_by=(select auth.uid()) and (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage')));
create policy "handover managers or recipients update" on public.operations_handovers for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage') or exists (select 1 from public.memberships incoming where incoming.id=incoming_membership_id and incoming.user_id=(select auth.uid()) and incoming.is_active)) with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage') or exists (select 1 from public.memberships incoming where incoming.id=incoming_membership_id and incoming.user_id=(select auth.uid()) and incoming.is_active));

create policy "operations managers read emergency contacts" on public.emergency_contacts for select to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "event members read active emergency contacts" on public.emergency_contacts for select to authenticated using (is_active and app_private.is_event_member(event_edition_id));
create policy "operations managers create emergency contacts" on public.emergency_contacts for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "operations managers update emergency contacts" on public.emergency_contacts for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));

create policy "event members read active offline fallback" on public.offline_fallbacks for select to authenticated using ((status='active' and app_private.is_event_member(event_edition_id)) or app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "operations managers create offline fallback" on public.offline_fallbacks for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "operations managers update offline fallback" on public.offline_fallbacks for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));

create policy "event members read readiness checks" on public.event_readiness_checks for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit leads create readiness checks" on public.event_readiness_checks for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));
create policy "unit leads update readiness checks" on public.event_readiness_checks for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'operations.manage') or app_private.has_event_permission(event_edition_id,'operations.manage'));

create or replace function app_private.validate_incident_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_event uuid; owner_active boolean; owner_ends timestamptz;
begin
  if tg_op='UPDATE' and (new.event_edition_id is distinct from old.event_edition_id or new.organizational_unit_id is distinct from old.organizational_unit_id or new.reported_by is distinct from old.reported_by) then
    raise exception 'Incident identity and scope are immutable' using errcode='23514';
  end if;
  if new.owner_membership_id is not null then
    select event_edition_id,is_active,ends_at into owner_event,owner_active,owner_ends from public.memberships where id=new.owner_membership_id;
    if owner_event is distinct from new.event_edition_id or not coalesce(owner_active,false) or (owner_ends is not null and owner_ends<=now()) then
      raise exception 'Incident owner must be active in the same event' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_incident_scope() from public,anon,authenticated;
create trigger validate_incident_scope_before_write before insert or update on public.operational_incidents for each row execute function app_private.validate_incident_scope();

create or replace function app_private.enforce_incident_workflow()
returns trigger language plpgsql security definer set search_path = '' as $$
declare allowed boolean := false;
begin
  if old.status=new.status then return new; end if;
  if old.status='reported' and new.status in ('acknowledged','in_progress','escalated','resolved') then allowed:=true;
  elsif old.status='acknowledged' and new.status in ('in_progress','escalated','resolved') then allowed:=true;
  elsif old.status='in_progress' and new.status in ('escalated','resolved') then allowed:=true;
  elsif old.status='escalated' and new.status in ('acknowledged','in_progress','resolved') then allowed:=true;
  elsif old.status='resolved' and new.status in ('in_progress','closed') then allowed:=true;
  end if;
  if not allowed then raise exception 'Incident status transition is not allowed' using errcode='23514'; end if;
  if new.status='resolved' and new.resolved_at is null then new.resolved_at:=now(); end if;
  if new.status='closed' and new.resolved_at is null then new.resolved_at:=now(); end if;
  if new.status='in_progress' and old.status='resolved' then new.resolved_at:=null; end if;
  return new;
end;
$$;
revoke all on function app_private.enforce_incident_workflow() from public,anon,authenticated;
create trigger enforce_incident_workflow_before_update before update of status on public.operational_incidents for each row execute function app_private.enforce_incident_workflow();

create or replace function app_private.record_incident_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into public.incident_updates(event_edition_id,incident_id,author_id,update_type,message)
      values(new.event_edition_id,new.id,new.reported_by,'opened',new.description);
  elsif old.status is distinct from new.status then
    insert into public.incident_updates(event_edition_id,incident_id,author_id,update_type,message)
      values(new.event_edition_id,new.id,(select auth.uid()),case when new.status='escalated' then 'escalation' when new.status in ('resolved','closed') then 'resolution' else 'status' end,old.status||' -> '||new.status);
  end if;
  return new;
end;
$$;
revoke all on function app_private.record_incident_history() from public,anon,authenticated;
create trigger record_incident_history_after_write after insert or update on public.operational_incidents for each row execute function app_private.record_incident_history();

create or replace function app_private.guard_handover_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id or new.organizational_unit_id is distinct from old.organizational_unit_id
    or new.outgoing_membership_id is distinct from old.outgoing_membership_id or new.incoming_membership_id is distinct from old.incoming_membership_id
    or new.created_by is distinct from old.created_by then
    raise exception 'Handover assignment and scope are immutable' using errcode='23514';
  end if;
  if old.status='pending' and new.status='pending'
     and (app_private.has_unit_permission(old.organizational_unit_id,'operations.manage')
       or app_private.has_event_permission(old.event_edition_id,'operations.manage')) then
    return new;
  end if;
  if old.status<>'pending' or new.status not in ('accepted','cancelled') then
    raise exception 'Pending handover may be accepted or cancelled once' using errcode='23514';
  end if;
  if new.status='accepted' and (new.accepted_by is distinct from (select auth.uid()) or new.accepted_at is null) then
    raise exception 'Incoming handover must be accepted by the signed-in recipient' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_handover_decision() from public,anon,authenticated;
create trigger guard_handover_decision_before_update before update on public.operations_handovers for each row execute function app_private.guard_handover_decision();

create or replace function app_private.validate_handover_members()
returns trigger language plpgsql security definer set search_path = '' as $$
declare outgoing_unit uuid; outgoing_event uuid; outgoing_active boolean; outgoing_ends timestamptz;
        incoming_unit uuid; incoming_event uuid; incoming_active boolean; incoming_ends timestamptz;
begin
  select organizational_unit_id,event_edition_id,is_active,ends_at into outgoing_unit,outgoing_event,outgoing_active,outgoing_ends
    from public.memberships where id=new.outgoing_membership_id;
  select organizational_unit_id,event_edition_id,is_active,ends_at into incoming_unit,incoming_event,incoming_active,incoming_ends
    from public.memberships where id=new.incoming_membership_id;
  if outgoing_unit is distinct from new.organizational_unit_id or incoming_unit is distinct from new.organizational_unit_id
     or outgoing_event is distinct from new.event_edition_id or incoming_event is distinct from new.event_edition_id
     or not coalesce(outgoing_active,false) or not coalesce(incoming_active,false)
     or (outgoing_ends is not null and outgoing_ends<=now()) or (incoming_ends is not null and incoming_ends<=now()) then
    raise exception 'Both handover members must be active in the responsible unit' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_handover_members() from public,anon,authenticated;
create trigger validate_handover_members_before_write before insert or update on public.operations_handovers
  for each row execute function app_private.validate_handover_members();

create or replace function app_private.guard_handover_recipient_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status='pending' and exists (select 1 from public.memberships membership
      where membership.id=old.incoming_membership_id and membership.user_id=(select auth.uid()))
      and not app_private.has_unit_permission(old.organizational_unit_id,'operations.manage')
      and not app_private.has_event_permission(old.event_edition_id,'operations.manage') then
    if new.status<>'accepted' or new.open_incidents is distinct from old.open_incidents
       or new.outstanding_tasks is distinct from old.outstanding_tasks
       or new.supply_notes is distinct from old.supply_notes
       or new.general_notes is distinct from old.general_notes
       or new.venue_space_id is distinct from old.venue_space_id
       or new.handover_at is distinct from old.handover_at then
      raise exception 'Incoming recipient may only accept a pending handover' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_handover_recipient_edit() from public,anon,authenticated;
create trigger guard_handover_recipient_edit_before_update before update on public.operations_handovers
  for each row execute function app_private.guard_handover_recipient_edit();

create or replace function app_private.stamp_announcement_publish()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status is distinct from new.status and new.status='published' then
    if new.published_by is distinct from (select auth.uid()) then
      raise exception 'Published announcement actor must be the signed-in user' using errcode='23514';
    end if;
    if new.published_at is null then new.published_at:=now(); end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.stamp_announcement_publish() from public,anon,authenticated;
create trigger stamp_announcement_publish_before_update before update on public.operational_announcements
  for each row execute function app_private.stamp_announcement_publish();

create trigger audit_operational_incidents after insert or update or delete on public.operational_incidents for each row execute function app_private.audit_scoped_row_change('operational_incident');
create trigger audit_operational_announcements after insert or update or delete on public.operational_announcements for each row execute function app_private.audit_scoped_row_change('operational_announcement');
create trigger audit_operations_handovers after insert or update or delete on public.operations_handovers for each row execute function app_private.audit_scoped_row_change('operations_handover');
create trigger audit_emergency_contacts after insert or update or delete on public.emergency_contacts for each row execute function app_private.audit_scoped_row_change('emergency_contact');
create trigger audit_offline_fallbacks after insert or update or delete on public.offline_fallbacks for each row execute function app_private.audit_scoped_row_change('offline_fallback');
create trigger audit_event_readiness after insert or update or delete on public.event_readiness_checks for each row execute function app_private.audit_scoped_row_change('event_readiness');
