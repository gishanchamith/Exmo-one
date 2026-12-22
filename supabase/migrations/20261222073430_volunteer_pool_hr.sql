-- Extend the event-scoped volunteer record into a usable HR pool.
alter table public.volunteer_profiles
  add column skills text[] not null default '{}',
  add column interests text[] not null default '{}',
  add column availability_days text[] not null default '{}',
  add column availability_notes text not null default '',
  add column onboarding_status text not null default 'not_started',
  add column preferred_contact_method text not null default 'email';

alter table public.volunteer_profiles
  add constraint volunteer_profiles_skills_check
    check (cardinality(skills) <= 24 and array_position(skills, '') is null),
  add constraint volunteer_profiles_interests_check
    check (cardinality(interests) <= 24 and array_position(interests, '') is null),
  add constraint volunteer_profiles_availability_days_check
    check (cardinality(availability_days) <= 8 and availability_days <@ array['monday','tuesday','wednesday','thursday','friday','saturday','sunday','flexible']::text[]),
  add constraint volunteer_profiles_availability_notes_check
    check (char_length(availability_notes) <= 1200),
  add constraint volunteer_profiles_onboarding_status_check
    check (onboarding_status in ('not_started','in_progress','complete','waived')),
  add constraint volunteer_profiles_contact_method_check
    check (preferred_contact_method in ('email','phone','whatsapp','none'));

-- One person may support several committees, with a durable history per unit.
create table public.volunteer_unit_assignments (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  volunteer_profile_id uuid not null,
  organizational_unit_id uuid not null,
  assignment_title text not null default 'Volunteer' check (char_length(btrim(assignment_title)) between 2 and 120),
  status text not null default 'pending' check (status in ('pending','active','ended')),
  starts_on date not null default current_date,
  ends_on date,
  notes text not null default '' check (char_length(notes) <= 1200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id,event_edition_id),
  foreign key (volunteer_profile_id,event_edition_id) references public.volunteer_profiles(id,event_edition_id) on delete cascade,
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  check (ends_on is null or ends_on >= starts_on)
);
create unique index volunteer_unit_assignments_one_current_idx
  on public.volunteer_unit_assignments(volunteer_profile_id,organizational_unit_id)
  where status in ('pending','active');
create index volunteer_unit_assignments_unit_idx
  on public.volunteer_unit_assignments(organizational_unit_id,status,starts_on desc);
create index volunteer_unit_assignments_person_idx
  on public.volunteer_unit_assignments(volunteer_profile_id,status);

create or replace function app_private.guard_volunteer_unit_assignment_scope()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id
     or new.volunteer_profile_id is distinct from old.volunteer_profile_id
     or new.organizational_unit_id is distinct from old.organizational_unit_id then
    raise exception 'Volunteer assignment identity and unit cannot be changed; end the old assignment and create a new one' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_volunteer_unit_assignment_scope() from public, anon, authenticated;
create trigger guard_volunteer_unit_assignment_scope_before_update
  before update on public.volunteer_unit_assignments
  for each row execute function app_private.guard_volunteer_unit_assignment_scope();

update public.roles
set permissions = permissions || '["people.manage"]'::jsonb
where name in (
  'Chairperson','Vice Chairperson','Executive Officer','Committee Head','Assistant Committee Head',
  'Programme Head','Programme Assistant Head','Logistics Head','Logistics Assistant Head',
  'Subcommittee Lead','Assistant Subcommittee Lead','Faculty Coordinator','Department Coordinator',
  'Departmental Coordinator','Departmental OC Head'
);

alter table public.volunteer_unit_assignments enable row level security;
revoke all on public.volunteer_unit_assignments from anon, authenticated;
grant select, insert, update on public.volunteer_unit_assignments to authenticated;

drop policy if exists "volunteer managers and volunteers read profiles" on public.volunteer_profiles;
drop policy if exists "volunteer managers create profiles" on public.volunteer_profiles;
drop policy if exists "volunteer managers update profiles" on public.volunteer_profiles;

create policy "HR and responsible coordinators read volunteer profiles"
  on public.volunteer_profiles for select to authenticated using (
    user_id = (select auth.uid())
    or app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_profiles.id
        and assignment.event_edition_id = volunteer_profiles.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  );
create policy "HR and unit people managers create volunteer profiles"
  on public.volunteer_profiles for insert to authenticated with check (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
  );
create policy "HR and responsible coordinators update volunteer profiles"
  on public.volunteer_profiles for update to authenticated using (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_profiles.id
        and assignment.event_edition_id = volunteer_profiles.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  ) with check (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_profiles.id
        and assignment.event_edition_id = volunteer_profiles.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  );

create policy "assigned units and HR read volunteer assignments"
  on public.volunteer_unit_assignments for select to authenticated using (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
  );
create policy "HR assigns volunteers across committees"
  on public.volunteer_unit_assignments for insert to authenticated with check (
    app_private.has_event_permission(event_edition_id,'people.manage')
    and exists (
      select 1 from public.volunteer_profiles volunteer
      where volunteer.id = volunteer_profile_id
        and volunteer.event_edition_id = volunteer_unit_assignments.event_edition_id
        and volunteer.organizational_unit_id <> volunteer_unit_assignments.organizational_unit_id
    )
  );
create policy "HR and assigned unit coordinators update assignments"
  on public.volunteer_unit_assignments for update to authenticated using (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
  ) with check (
    app_private.has_unit_permission(organizational_unit_id,'people.manage')
    or app_private.has_event_permission(event_edition_id,'people.manage')
  );
