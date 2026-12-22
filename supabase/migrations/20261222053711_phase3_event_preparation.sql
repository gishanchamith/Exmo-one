-- Phase 3: exhibition intake, programme/space reservations, resources, volunteers, and sponsorship.
set search_path = public,extensions;
create extension if not exists btree_gist with schema extensions;

update public.roles
set permissions = permissions || '["eventprep.manage"]'::jsonb
where name in ('Chairperson','Vice Chairperson','Committee Head');

create table public.event_spaces (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  parent_space_id uuid,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  space_type text not null check (space_type in ('venue','hall','room','stage','zone','booth_area','outdoor','other')),
  location_details text not null default '' check (char_length(location_details) <= 1000),
  capacity integer check (capacity is null or capacity > 0),
  accessibility_notes text not null default '' check (char_length(accessibility_notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (parent_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (parent_space_id is null or parent_space_id <> id)
);
create index event_spaces_event_parent_idx on public.event_spaces(event_edition_id,parent_space_id,name);

create table public.programme_sessions (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text not null default '' check (char_length(description) <= 6000),
  session_type text not null default 'session' check (session_type in ('opening','keynote','session','workshop','performance','ceremony','break','other')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone_name text not null default 'Asia/Colombo' check (char_length(timezone_name) between 3 and 80),
  status text not null default 'draft' check (status in ('draft','confirmed','live','completed','cancelled')),
  presenter text not null default '' check (char_length(presenter) <= 240),
  drive_url text check (drive_url is null or drive_url ~* '^https://(drive|docs)\.google\.com/'),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (ends_at > starts_at)
);
alter table public.programme_sessions add constraint programme_sessions_no_venue_overlap
  exclude using gist (venue_space_id with =, tstzrange(starts_at,ends_at,'[)') with &&)
  where (venue_space_id is not null and status <> 'cancelled');
create index programme_sessions_event_time_idx on public.programme_sessions(event_edition_id,starts_at) where status <> 'cancelled';

create table public.resource_inventory (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  category text not null check (category in ('av','furniture','power','transport','signage','it','safety','consumable','other')),
  unit_label text not null default 'unit' check (char_length(unit_label) <= 32),
  quantity_total integer not null check (quantity_total > 0),
  location text not null default '' check (char_length(location) <= 240),
  notes text not null default '' check (char_length(notes) <= 3000),
  status text not null default 'available' check (status in ('available','maintenance','retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict
);
create index resource_inventory_unit_idx on public.resource_inventory(organizational_unit_id,status,name);

create table public.resource_allocations (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  resource_item_id uuid not null,
  programme_session_id uuid,
  venue_space_id uuid,
  quantity integer not null check (quantity > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'reserved' check (status in ('reserved','issued','returned','cancelled')),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (resource_item_id,event_edition_id) references public.resource_inventory(id,event_edition_id) on delete restrict,
  foreign key (programme_session_id,event_edition_id) references public.programme_sessions(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (ends_at > starts_at),
  check (programme_session_id is not null or venue_space_id is not null)
);
create index resource_allocations_resource_time_idx on public.resource_allocations(resource_item_id,starts_at,ends_at) where status <> 'cancelled';

create table public.exhibitors (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  assigned_space_id uuid,
  organization_name text not null check (char_length(btrim(organization_name)) between 2 and 180),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 160),
  contact_email text not null check (char_length(contact_email) between 3 and 320),
  contact_phone text not null default '' check (char_length(contact_phone) <= 60),
  category text not null default 'other' check (category in ('education','technology','community','food','retail','arts','other')),
  application_status text not null default 'submitted' check (application_status in ('draft','submitted','under_review','approved','waitlisted','rejected','withdrawn')),
  booth_requirements text not null default '' check (char_length(booth_requirements) <= 3000),
  accessibility_needs text not null default '' check (char_length(accessibility_needs) <= 2000),
  safety_notes text not null default '' check (char_length(safety_notes) <= 2000),
  booth_label text not null default '' check (char_length(booth_label) <= 80),
  drive_url text check (drive_url is null or drive_url ~* '^https://(drive|docs)\.google\.com/'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (assigned_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict
);
create unique index exhibitors_unique_booth_label_idx on public.exhibitors(assigned_space_id,booth_label)
  where assigned_space_id is not null and booth_label <> '';
create index exhibitors_event_status_idx on public.exhibitors(event_edition_id,application_status,organization_name);

create table public.exhibitor_readiness_items (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  exhibitor_id uuid not null,
  code text not null check (char_length(code) between 2 and 64),
  label text not null check (char_length(btrim(label)) between 2 and 180),
  status text not null default 'not_started' check (status in ('not_started','in_progress','complete','blocked','not_applicable')),
  due_on date,
  notes text not null default '' check (char_length(notes) <= 2000),
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (exhibitor_id,event_edition_id) references public.exhibitors(id,event_edition_id) on delete cascade,
  unique (exhibitor_id,code)
);

create table public.volunteer_profiles (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  user_id uuid references public.profiles(id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  email text not null check (char_length(email) between 3 and 320),
  phone text not null default '' check (char_length(phone) <= 60),
  emergency_contact text not null default '' check (char_length(emergency_contact) <= 240),
  notes text not null default '' check (char_length(notes) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  unique (event_edition_id,email)
);
create index volunteer_profiles_unit_idx on public.volunteer_profiles(organizational_unit_id,is_active,full_name);

create table public.volunteer_shifts (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  venue_space_id uuid,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer not null check (capacity > 0),
  status text not null default 'open' check (status in ('open','filled','in_progress','completed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict,
  foreign key (venue_space_id,event_edition_id) references public.event_spaces(id,event_edition_id) on delete restrict,
  check (ends_at > starts_at)
);
create index volunteer_shifts_event_time_idx on public.volunteer_shifts(event_edition_id,starts_at) where status <> 'cancelled';

create table public.volunteer_shift_assignments (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  volunteer_profile_id uuid not null,
  shift_id uuid not null,
  status text not null default 'assigned' check (status in ('assigned','confirmed','checked_in','completed','no_show','cancelled')),
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  attendance_note text not null default '' check (char_length(attendance_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (volunteer_profile_id,event_edition_id) references public.volunteer_profiles(id,event_edition_id) on delete cascade,
  foreign key (shift_id,event_edition_id) references public.volunteer_shifts(id,event_edition_id) on delete cascade,
  unique (volunteer_profile_id,shift_id),
  check ((status in ('checked_in','completed')) = (checked_in_at is not null)),
  check ((status='completed') = (checked_out_at is not null)),
  check (checked_out_at is null or checked_in_at is not null)
);
create index volunteer_assignments_shift_idx on public.volunteer_shift_assignments(shift_id,status);
create index volunteer_assignments_person_idx on public.volunteer_shift_assignments(volunteer_profile_id,status);

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  organization_name text not null check (char_length(btrim(organization_name)) between 2 and 180),
  tier text not null default 'other' check (char_length(tier) between 2 and 80),
  contact_name text not null default '' check (char_length(contact_name) <= 160),
  contact_email text not null default '' check (char_length(contact_email) <= 320),
  contact_phone text not null default '' check (char_length(contact_phone) <= 60),
  commitment_summary text not null default '' check (char_length(commitment_summary) <= 4000),
  status text not null default 'prospect' check (status in ('prospect','contacted','negotiating','confirmed','declined','fulfilled')),
  drive_url text check (drive_url is null or drive_url ~* '^https://(drive|docs)\.google\.com/'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete restrict
);
create index sponsors_event_status_idx on public.sponsors(event_edition_id,status,organization_name);

create table public.sponsor_deliverables (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  sponsor_id uuid not null,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text not null default '' check (char_length(description) <= 3000),
  due_on date,
  status text not null default 'planned' check (status in ('planned','in_progress','delivered','missed','cancelled')),
  owner_membership_id uuid references public.memberships(id) on delete set null,
  drive_url text check (drive_url is null or drive_url ~* '^https://(drive|docs)\.google\.com/'),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (sponsor_id,event_edition_id) references public.sponsors(id,event_edition_id) on delete cascade,
  check ((status='delivered') = (completed_at is not null))
);
create index sponsor_deliverables_due_idx on public.sponsor_deliverables(event_edition_id,due_on,status);

alter table public.event_spaces enable row level security;
alter table public.programme_sessions enable row level security;
alter table public.resource_inventory enable row level security;
alter table public.resource_allocations enable row level security;
alter table public.exhibitors enable row level security;
alter table public.exhibitor_readiness_items enable row level security;
alter table public.volunteer_profiles enable row level security;
alter table public.volunteer_shifts enable row level security;
alter table public.volunteer_shift_assignments enable row level security;
alter table public.sponsors enable row level security;
alter table public.sponsor_deliverables enable row level security;

revoke all on table public.event_spaces,public.programme_sessions,public.resource_inventory,public.resource_allocations,
  public.exhibitors,public.exhibitor_readiness_items,public.volunteer_profiles,public.volunteer_shifts,
  public.volunteer_shift_assignments,public.sponsors,public.sponsor_deliverables from anon,authenticated;
grant select on public.event_spaces,public.programme_sessions,public.resource_inventory,public.resource_allocations,
  public.exhibitors,public.exhibitor_readiness_items,public.volunteer_profiles,public.volunteer_shifts,
  public.volunteer_shift_assignments,public.sponsors,public.sponsor_deliverables to authenticated;
grant insert,update on public.event_spaces,public.programme_sessions,public.resource_inventory,public.resource_allocations,
  public.exhibitors,public.exhibitor_readiness_items,public.volunteer_profiles,public.volunteer_shifts,
  public.volunteer_shift_assignments,public.sponsors,public.sponsor_deliverables to authenticated;

create policy "event members read public prep spaces and programme" on public.event_spaces for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "event unit managers manage prep spaces" on public.event_spaces for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "event unit managers update prep spaces" on public.event_spaces for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));

create policy "event members read programme" on public.programme_sessions for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit leads manage programme" on public.programme_sessions for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "unit leads update programme" on public.programme_sessions for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));

create policy "event members read resource inventory" on public.resource_inventory for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit leads manage resource inventory" on public.resource_inventory for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "unit leads update resource inventory" on public.resource_inventory for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));

create policy "event members read resource allocations" on public.resource_allocations for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit leads manage resource allocations" on public.resource_allocations for insert to authenticated with check (exists (select 1 from public.resource_inventory inventory where inventory.id=resource_item_id and (app_private.has_unit_permission(inventory.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(resource_allocations.event_edition_id,'eventprep.manage'))));
create policy "unit leads update resource allocations" on public.resource_allocations for update to authenticated using (exists (select 1 from public.resource_inventory inventory where inventory.id=resource_item_id and (app_private.has_unit_permission(inventory.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(resource_allocations.event_edition_id,'eventprep.manage')))) with check (exists (select 1 from public.resource_inventory inventory where inventory.id=resource_item_id and (app_private.has_unit_permission(inventory.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(resource_allocations.event_edition_id,'eventprep.manage'))));

create policy "exhibition managers read exhibitor applications" on public.exhibitors for select to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "exhibition managers create applications" on public.exhibitors for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "exhibition managers update applications" on public.exhibitors for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "exhibition managers read readiness" on public.exhibitor_readiness_items for select to authenticated using (exists (select 1 from public.exhibitors exhibitor where exhibitor.id=exhibitor_id and (app_private.has_unit_permission(exhibitor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(exhibitor.event_edition_id,'eventprep.manage'))));
create policy "exhibition managers manage readiness" on public.exhibitor_readiness_items for insert to authenticated with check (exists (select 1 from public.exhibitors exhibitor where exhibitor.id=exhibitor_id and (app_private.has_unit_permission(exhibitor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(exhibitor.event_edition_id,'eventprep.manage'))));
create policy "exhibition managers update readiness" on public.exhibitor_readiness_items for update to authenticated using (exists (select 1 from public.exhibitors exhibitor where exhibitor.id=exhibitor_id and (app_private.has_unit_permission(exhibitor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(exhibitor.event_edition_id,'eventprep.manage')))) with check (exists (select 1 from public.exhibitors exhibitor where exhibitor.id=exhibitor_id and (app_private.has_unit_permission(exhibitor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(exhibitor.event_edition_id,'eventprep.manage'))));

create policy "volunteer managers and volunteers read profiles" on public.volunteer_profiles for select to authenticated using (user_id=(select auth.uid()) or app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "volunteer managers create profiles" on public.volunteer_profiles for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "volunteer managers update profiles" on public.volunteer_profiles for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "event members read volunteer shifts" on public.volunteer_shifts for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit leads manage volunteer shifts" on public.volunteer_shifts for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "unit leads update volunteer shifts" on public.volunteer_shifts for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "volunteers and managers read assignments" on public.volunteer_shift_assignments for select to authenticated using (
  exists (select 1 from public.volunteer_profiles volunteer where volunteer.id=volunteer_profile_id and volunteer.user_id=(select auth.uid()))
  or exists (select 1 from public.volunteer_shifts shift where shift.id=shift_id and (app_private.has_unit_permission(shift.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(shift.event_edition_id,'eventprep.manage')))
);
create policy "shift managers create assignments" on public.volunteer_shift_assignments for insert to authenticated with check (exists (select 1 from public.volunteer_shifts shift where shift.id=shift_id and (app_private.has_unit_permission(shift.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(shift.event_edition_id,'eventprep.manage'))));
create policy "volunteers and managers update assignments" on public.volunteer_shift_assignments for update to authenticated using (
  exists (select 1 from public.volunteer_profiles volunteer where volunteer.id=volunteer_profile_id and volunteer.user_id=(select auth.uid()))
  or exists (select 1 from public.volunteer_shifts shift where shift.id=shift_id and (app_private.has_unit_permission(shift.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(shift.event_edition_id,'eventprep.manage')))
) with check (
  exists (select 1 from public.volunteer_profiles volunteer where volunteer.id=volunteer_profile_id and volunteer.user_id=(select auth.uid()))
  or exists (select 1 from public.volunteer_shifts shift where shift.id=shift_id and (app_private.has_unit_permission(shift.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(shift.event_edition_id,'eventprep.manage')))
);

create policy "sponsor managers read records" on public.sponsors for select to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "sponsor managers create records" on public.sponsors for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "sponsor managers update records" on public.sponsors for update to authenticated using (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage')) with check (app_private.has_unit_permission(organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(event_edition_id,'eventprep.manage'));
create policy "sponsor managers read deliverables" on public.sponsor_deliverables for select to authenticated using (exists (select 1 from public.sponsors sponsor where sponsor.id=sponsor_id and (app_private.has_unit_permission(sponsor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(sponsor.event_edition_id,'eventprep.manage'))));
create policy "sponsor managers create deliverables" on public.sponsor_deliverables for insert to authenticated with check (exists (select 1 from public.sponsors sponsor where sponsor.id=sponsor_id and (app_private.has_unit_permission(sponsor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(sponsor.event_edition_id,'eventprep.manage'))));
create policy "sponsor managers update deliverables" on public.sponsor_deliverables for update to authenticated using (exists (select 1 from public.sponsors sponsor where sponsor.id=sponsor_id and (app_private.has_unit_permission(sponsor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(sponsor.event_edition_id,'eventprep.manage')))) with check (exists (select 1 from public.sponsors sponsor where sponsor.id=sponsor_id and (app_private.has_unit_permission(sponsor.organizational_unit_id,'eventprep.manage') or app_private.has_event_permission(sponsor.event_edition_id,'eventprep.manage'))));

create or replace function app_private.prevent_resource_overallocation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare available integer; allocated bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.resource_item_id::text,0));
  select quantity_total into available from public.resource_inventory where id=new.resource_item_id;
  select coalesce(sum(allocation.quantity),0) into allocated from public.resource_allocations allocation
    where allocation.resource_item_id=new.resource_item_id and allocation.status <> 'cancelled'
      and allocation.starts_at < new.ends_at and allocation.ends_at > new.starts_at and allocation.id<>new.id;
  if new.status <> 'cancelled' and allocated + new.quantity > available then
    raise exception 'Resource allocation exceeds available stock for this time window' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_resource_overallocation() from public,anon,authenticated;
create trigger prevent_resource_overallocation_before_write before insert or update on public.resource_allocations
  for each row execute function app_private.prevent_resource_overallocation();

create or replace function app_private.prevent_inventory_underallocation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare max_allocated bigint;
begin
  if new.quantity_total < old.quantity_total then
    select coalesce(max((
      select coalesce(sum(allocation.quantity),0)
      from public.resource_allocations allocation
      where allocation.resource_item_id=new.id and allocation.status<>'cancelled'
        and allocation.starts_at<=boundary.starts_at and allocation.ends_at>boundary.starts_at
    )),0) into max_allocated
    from (select distinct starts_at from public.resource_allocations
      where resource_item_id=new.id and status<>'cancelled') boundary;
    if new.quantity_total < max_allocated then
      raise exception 'Inventory cannot be reduced below quantities already reserved' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_inventory_underallocation() from public,anon,authenticated;
create trigger prevent_inventory_underallocation_before_update before update of quantity_total on public.resource_inventory
  for each row execute function app_private.prevent_inventory_underallocation();

create or replace function app_private.prevent_event_space_cycle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cycle_found boolean;
begin
  if new.parent_space_id is null then return new; end if;
  with recursive ancestors(id,parent_space_id) as (
    select space.id,space.parent_space_id from public.event_spaces space
      where space.id=new.parent_space_id and space.event_edition_id=new.event_edition_id
    union all
    select parent.id,parent.parent_space_id from public.event_spaces parent
      join ancestors ancestor on parent.id=ancestor.parent_space_id
      where parent.event_edition_id=new.event_edition_id
  ) select exists(select 1 from ancestors where id=new.id) into cycle_found;
  if cycle_found then raise exception 'Event space hierarchy cannot contain a cycle' using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_event_space_cycle() from public,anon,authenticated;
create trigger prevent_event_space_cycle_before_write before insert or update of parent_space_id on public.event_spaces
  for each row execute function app_private.prevent_event_space_cycle();

create or replace function app_private.guard_eventprep_scope_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id then
    raise exception 'Event preparation records cannot move between event editions' using errcode='23514';
  end if;
  if tg_table_name in ('event_spaces','programme_sessions','resource_inventory','exhibitors','volunteer_profiles','volunteer_shifts','sponsors')
    and new.organizational_unit_id is distinct from old.organizational_unit_id then
    raise exception 'Event preparation record ownership is immutable' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_eventprep_scope_identity() from public,anon,authenticated;
create trigger guard_event_space_scope before update on public.event_spaces for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_programme_scope before update on public.programme_sessions for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_resource_scope before update on public.resource_inventory for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_exhibitor_scope before update on public.exhibitors for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_volunteer_profile_scope before update on public.volunteer_profiles for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_volunteer_shift_scope before update on public.volunteer_shifts for each row execute function app_private.guard_eventprep_scope_identity();
create trigger guard_sponsor_scope before update on public.sponsors for each row execute function app_private.guard_eventprep_scope_identity();

create or replace function app_private.validate_volunteer_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare conflict_found boolean; shift_capacity integer; assigned_count bigint; target_start timestamptz; target_end timestamptz; target_status text;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.volunteer_profile_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended(new.shift_id::text,1));
  select starts_at,ends_at,capacity,status into target_start,target_end,shift_capacity,target_status from public.volunteer_shifts where id=new.shift_id;
  if new.status not in ('cancelled','no_show') then
    if target_status='cancelled' then raise exception 'Cannot assign a volunteer to a cancelled shift' using errcode='23514'; end if;
    select exists(select 1 from public.volunteer_shift_assignments assignment join public.volunteer_shifts shift on shift.id=assignment.shift_id
      where assignment.volunteer_profile_id=new.volunteer_profile_id and assignment.id<>new.id
        and assignment.status not in ('cancelled','no_show') and shift.status<>'cancelled'
        and shift.starts_at<target_end and shift.ends_at>target_start) into conflict_found;
    select count(*) into assigned_count from public.volunteer_shift_assignments assignment
      where assignment.shift_id=new.shift_id and assignment.id<>new.id and assignment.status not in ('cancelled','no_show');
    if conflict_found then raise exception 'Volunteer already has an overlapping shift' using errcode='23514'; end if;
    if assigned_count >= shift_capacity then raise exception 'Volunteer shift has reached capacity' using errcode='23514'; end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_volunteer_assignment() from public,anon,authenticated;
create trigger validate_volunteer_assignment_before_write before insert or update on public.volunteer_shift_assignments
  for each row execute function app_private.validate_volunteer_assignment();

create or replace function app_private.validate_sponsor_deliverable_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_unit uuid; target_event uuid; member_unit uuid; member_event uuid; active boolean; member_ends timestamptz;
begin
  if new.owner_membership_id is null then return new; end if;
  select organizational_unit_id,event_edition_id into target_unit,target_event from public.sponsors where id=new.sponsor_id;
  select organizational_unit_id,event_edition_id,is_active,ends_at into member_unit,member_event,active,member_ends from public.memberships where id=new.owner_membership_id;
  if member_unit is distinct from target_unit or member_event is distinct from target_event or not coalesce(active,false)
     or (member_ends is not null and member_ends<=now()) then
    raise exception 'Deliverable owner must be active in the sponsor responsible unit' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_sponsor_deliverable_owner() from public,anon,authenticated;
create trigger validate_sponsor_deliverable_owner_before_write before insert or update on public.sponsor_deliverables
  for each row execute function app_private.validate_sponsor_deliverable_owner();

create trigger audit_event_spaces after insert or update or delete on public.event_spaces for each row execute function app_private.audit_scoped_row_change('event_space');
create trigger audit_programme_sessions after insert or update or delete on public.programme_sessions for each row execute function app_private.audit_scoped_row_change('programme_session');
create trigger audit_resource_inventory after insert or update or delete on public.resource_inventory for each row execute function app_private.audit_scoped_row_change('resource_inventory');
create trigger audit_exhibitors after insert or update or delete on public.exhibitors for each row execute function app_private.audit_scoped_row_change('exhibitor');
create trigger audit_volunteer_shifts after insert or update or delete on public.volunteer_shifts for each row execute function app_private.audit_scoped_row_change('volunteer_shift');
create trigger audit_sponsors after insert or update or delete on public.sponsors for each row execute function app_private.audit_scoped_row_change('sponsor');
