create table public.volunteer_training_records (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  volunteer_profile_id uuid not null,
  training_name text not null check (char_length(btrim(training_name)) between 3 and 160),
  status text not null default 'assigned'
    check (status in ('assigned','in_progress','complete','waived','expired')),
  assigned_on date not null default current_date,
  due_on date,
  completed_on date,
  evidence_url text check (evidence_url is null or evidence_url ~* '^https://(drive|docs)\.google\.com/'),
  notes text not null default '' check (char_length(notes) <= 1600),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (volunteer_profile_id,event_edition_id)
    references public.volunteer_profiles(id,event_edition_id) on delete restrict,
  check (due_on is null or due_on >= assigned_on),
  check ((status = 'complete') = (completed_on is not null))
);
create index volunteer_training_due_idx
  on public.volunteer_training_records(event_edition_id,status,due_on)
  where status in ('assigned','in_progress');
create index volunteer_training_person_idx
  on public.volunteer_training_records(volunteer_profile_id,assigned_on desc);

alter table public.volunteer_training_records enable row level security;
revoke all on public.volunteer_training_records from anon, authenticated;
grant select, insert, update on public.volunteer_training_records to authenticated;

create policy "HR coordinators read volunteer training"
  on public.volunteer_training_records for select to authenticated using (
    app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_profiles volunteer
      where volunteer.id = volunteer_training_records.volunteer_profile_id
        and volunteer.event_edition_id = volunteer_training_records.event_edition_id
        and app_private.has_unit_permission(volunteer.organizational_unit_id,'people.manage')
    )
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_training_records.volunteer_profile_id
        and assignment.event_edition_id = volunteer_training_records.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  );
create policy "HR coordinators assign volunteer training"
  on public.volunteer_training_records for insert to authenticated with check (
    app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_profiles volunteer
      where volunteer.id = volunteer_training_records.volunteer_profile_id
        and volunteer.event_edition_id = volunteer_training_records.event_edition_id
        and app_private.has_unit_permission(volunteer.organizational_unit_id,'people.manage')
    )
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_training_records.volunteer_profile_id
        and assignment.event_edition_id = volunteer_training_records.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  );
create policy "HR coordinators update volunteer training"
  on public.volunteer_training_records for update to authenticated using (
    app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_profiles volunteer
      where volunteer.id = volunteer_training_records.volunteer_profile_id
        and volunteer.event_edition_id = volunteer_training_records.event_edition_id
        and app_private.has_unit_permission(volunteer.organizational_unit_id,'people.manage')
    )
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_training_records.volunteer_profile_id
        and assignment.event_edition_id = volunteer_training_records.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  ) with check (
    app_private.has_event_permission(event_edition_id,'people.manage')
    or exists (
      select 1 from public.volunteer_profiles volunteer
      where volunteer.id = volunteer_training_records.volunteer_profile_id
        and volunteer.event_edition_id = volunteer_training_records.event_edition_id
        and app_private.has_unit_permission(volunteer.organizational_unit_id,'people.manage')
    )
    or exists (
      select 1 from public.volunteer_unit_assignments assignment
      where assignment.volunteer_profile_id = volunteer_training_records.volunteer_profile_id
        and assignment.event_edition_id = volunteer_training_records.event_edition_id
        and assignment.status = 'active'
        and app_private.has_unit_permission(assignment.organizational_unit_id,'people.manage')
    )
  );

create or replace function app_private.guard_volunteer_training_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id
     or new.volunteer_profile_id is distinct from old.volunteer_profile_id then
    raise exception 'Training record volunteer and event cannot be changed' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_volunteer_training_identity() from public, anon, authenticated;
create trigger guard_volunteer_training_identity_before_update
  before update on public.volunteer_training_records
  for each row execute function app_private.guard_volunteer_training_identity();

create trigger audit_volunteer_training_records
  after insert or update on public.volunteer_training_records
  for each row execute function app_private.audit_scoped_row_change('volunteer_training');
