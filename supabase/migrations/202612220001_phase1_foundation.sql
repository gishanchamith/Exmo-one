create extension if not exists pgcrypto;

create type public.event_phase as enum ('initiation','planning','preparation','execution','event_days','post_event','archived');
create type public.task_status as enum ('draft','assigned','in_progress','submitted_for_review','approved','completed','blocked','on_hold','changes_requested','reopened','cancelled');
create type public.task_priority as enum ('low','normal','high','critical');

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

create table public.event_editions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  year smallint not null,
  description text not null default '',
  planning_starts_on date,
  starts_on date,
  ends_on date,
  phase public.event_phase not null default 'initiation',
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (name, year),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  university_id text,
  faculty text,
  department text,
  batch text,
  avatar_url text,
  contact_email text,
  status text not null default 'active' check (status in ('active','suspended','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function app_private.create_profile_for_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, contact_email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, 'member'), '@', 1)),
    new.email
  ) on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function app_private.create_profile_for_auth_user() from public, anon, authenticated;
create trigger create_profile_after_auth_signup
  after insert on auth.users
  for each row execute function app_private.create_profile_for_auth_user();

create table public.organizational_units (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete restrict,
  parent_id uuid,
  name text not null,
  unit_type text not null check (unit_type in ('executive','committee','subcommittee','faculty','department','departmental_oc','society','working_group','external','other')),
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, event_edition_id),
  foreign key (parent_id, event_edition_id) references public.organizational_units(id, event_edition_id) on delete restrict,
  check (parent_id is null or parent_id <> id)
);
create index organizational_units_parent_idx on public.organizational_units(event_edition_id, parent_id);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  name text not null,
  description text not null default '',
  permissions jsonb not null default '[]'::jsonb,
  is_system_role boolean not null default false,
  created_at timestamptz not null default now(),
  unique (event_edition_id, name)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  foreign key (organizational_unit_id, event_edition_id) references public.organizational_units(id, event_edition_id) on delete cascade,
  unique (event_edition_id, organizational_unit_id, user_id),
  check (ends_at is null or ends_at > starts_at)
);
create index memberships_user_idx on public.memberships(user_id, event_edition_id) where is_active;

create table public.role_assignments (
  membership_id uuid not null references public.memberships(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (membership_id, role_id)
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete restrict,
  owner_unit_id uuid not null,
  name text not null,
  description text not null default '',
  objectives text not null default '',
  status text not null default 'proposed' check (status in ('proposed','approved','planned','in_progress','on_hold','at_risk','completed','cancelled','archived')),
  priority public.task_priority not null default 'normal',
  starts_on date,
  due_on date,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_unit_id, event_edition_id) references public.organizational_units(id, event_edition_id) on delete restrict,
  check (due_on is null or starts_on is null or due_on >= starts_on)
);
create index projects_edition_status_idx on public.projects(event_edition_id, status, due_on);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete restrict,
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  description text not null default '',
  due_on date,
  weight numeric(5,2) not null default 1 check (weight > 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index milestones_project_idx on public.milestones(project_id, due_on);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete restrict,
  project_id uuid references public.projects(id) on delete set null,
  milestone_id uuid references public.milestones(id) on delete set null,
  organizational_unit_id uuid not null,
  parent_task_id uuid references public.tasks(id) on delete restrict,
  title text not null,
  description text not null default '',
  owner_id uuid references public.profiles(id) on delete set null,
  reviewer_id uuid references public.profiles(id) on delete set null,
  status public.task_status not null default 'draft',
  priority public.task_priority not null default 'normal',
  progress smallint not null default 0 check (progress between 0 and 100),
  starts_on date,
  due_on date,
  requires_review boolean not null default false,
  acceptance_criteria text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id, event_edition_id) references public.organizational_units(id, event_edition_id) on delete restrict,
  check (due_on is null or starts_on is null or due_on >= starts_on),
  check (not requires_review or reviewer_id is not null),
  check (status <> 'completed' or completed_at is not null)
);
create index tasks_edition_status_due_idx on public.tasks(event_edition_id, status, due_on);
create index tasks_owner_due_idx on public.tasks(owner_id, due_on) where owner_id is not null;
create index tasks_unit_idx on public.tasks(organizational_unit_id, status);

create table public.task_dependencies (
  task_id uuid not null references public.tasks(id) on delete cascade,
  depends_on_task_id uuid not null references public.tasks(id) on delete cascade,
  dependency_type text not null default 'finish_to_start' check (dependency_type in ('finish_to_start','blocks','related_to')),
  created_at timestamptz not null default now(),
  primary key (task_id, depends_on_task_id),
  check (task_id <> depends_on_task_id)
);

create table public.task_status_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  from_status public.task_status,
  to_status public.task_status not null,
  changed_by uuid references public.profiles(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text not null default '',
  href text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  event_edition_id uuid references public.event_editions(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  previous_state jsonb,
  new_state jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_event_created_idx on public.audit_logs(event_edition_id, created_at desc);

create or replace function app_private.is_event_member(target_event uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.event_edition_id = target_event and m.user_id = (select auth.uid())
      and m.is_active and (m.ends_at is null or m.ends_at > now())
  );
$$;
revoke all on function app_private.is_event_member(uuid) from public, anon;
grant execute on function app_private.is_event_member(uuid) to authenticated;

create or replace function app_private.is_unit_member(target_unit uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organizational_unit_id = target_unit and m.user_id = (select auth.uid())
      and m.is_active and (m.ends_at is null or m.ends_at > now())
  );
$$;
revoke all on function app_private.is_unit_member(uuid) from public, anon;
grant execute on function app_private.is_unit_member(uuid) to authenticated;

alter table public.event_editions enable row level security;
alter table public.profiles enable row level security;
alter table public.organizational_units enable row level security;
alter table public.roles enable row level security;
alter table public.memberships enable row level security;
alter table public.role_assignments enable row level security;
alter table public.projects enable row level security;
alter table public.milestones enable row level security;
alter table public.tasks enable row level security;
alter table public.task_dependencies enable row level security;
alter table public.task_status_history enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy "event members read editions" on public.event_editions for select to authenticated using (app_private.is_event_member(id));
create policy "users read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "users update own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "event members read org units" on public.organizational_units for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "event members read roles" on public.roles for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "members read memberships" on public.memberships for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "members read role assignments" on public.role_assignments for select to authenticated using (exists (select 1 from public.memberships m where m.id = membership_id and app_private.is_event_member(m.event_edition_id)));
create policy "event members read projects" on public.projects for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit members create projects" on public.projects for insert to authenticated with check (app_private.is_unit_member(owner_unit_id) and app_private.is_event_member(event_edition_id));
create policy "unit members update projects" on public.projects for update to authenticated using (app_private.is_unit_member(owner_unit_id)) with check (app_private.is_unit_member(owner_unit_id));
create policy "event members read milestones" on public.milestones for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "event members read tasks" on public.tasks for select to authenticated using (app_private.is_event_member(event_edition_id));
create policy "unit members create tasks" on public.tasks for insert to authenticated with check (app_private.is_unit_member(organizational_unit_id) and app_private.is_event_member(event_edition_id));
create policy "unit members update tasks" on public.tasks for update to authenticated using (app_private.is_unit_member(organizational_unit_id)) with check (app_private.is_unit_member(organizational_unit_id));
create policy "event members read dependencies" on public.task_dependencies for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id and app_private.is_event_member(t.event_edition_id)));
create policy "event members read task history" on public.task_status_history for select to authenticated using (exists (select 1 from public.tasks t where t.id = task_id and app_private.is_event_member(t.event_edition_id)));
create policy "users read own notifications" on public.notifications for select to authenticated using (recipient_id = (select auth.uid()) and app_private.is_event_member(event_edition_id));
create policy "users update own notifications" on public.notifications for update to authenticated using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
create policy "event executive audit readers" on public.audit_logs for select to authenticated using (actor_id = (select auth.uid()));

revoke all on table public.event_editions, public.profiles, public.organizational_units, public.roles,
  public.memberships, public.role_assignments, public.projects, public.milestones, public.tasks,
  public.task_dependencies, public.task_status_history, public.notifications, public.audit_logs
  from anon, authenticated;

grant select on public.event_editions, public.organizational_units, public.roles, public.memberships,
  public.role_assignments, public.projects, public.milestones, public.tasks,
  public.task_dependencies, public.task_status_history, public.notifications, public.audit_logs to authenticated;
grant insert, update on public.projects, public.tasks to authenticated;
grant select, update on public.profiles to authenticated;
grant update on public.notifications to authenticated;
revoke update on public.profiles from authenticated;
grant update (full_name, university_id, faculty, department, batch, avatar_url, contact_email) on public.profiles to authenticated;

create or replace function app_private.audit_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by, note)
    values (new.id, null, new.status, (select auth.uid()), 'Task created');
    insert into public.audit_logs (event_edition_id, actor_id, entity_type, entity_id, action, new_state)
    values (new.event_edition_id, (select auth.uid()), 'task', new.id::text, 'created', jsonb_build_object('title',new.title,'status',new.status));
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, (select auth.uid()));
    insert into public.audit_logs (event_edition_id, actor_id, entity_type, entity_id, action, previous_state, new_state)
    values (new.event_edition_id, (select auth.uid()), 'task', new.id::text, 'status_changed', jsonb_build_object('status',old.status), jsonb_build_object('status',new.status));
  end if;
  return new;
end;
$$;
revoke all on function app_private.audit_task_change() from public, anon, authenticated;
create trigger audit_task_changes after insert or update on public.tasks
  for each row execute function app_private.audit_task_change();
