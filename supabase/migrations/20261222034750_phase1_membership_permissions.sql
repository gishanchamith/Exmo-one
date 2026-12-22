-- Role-based authorization helpers. Permission values are stored in roles.permissions JSON arrays.
create or replace function app_private.has_event_permission(target_event uuid, required_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.role_assignments ra on ra.membership_id = m.id
    join public.roles r on r.id = ra.role_id and r.event_edition_id = m.event_edition_id
    where m.event_edition_id = target_event
      and m.user_id = (select auth.uid())
      and m.is_active and (m.ends_at is null or m.ends_at > now())
      and r.permissions ? required_permission
  );
$$;
revoke all on function app_private.has_event_permission(uuid,text) from public, anon;
grant execute on function app_private.has_event_permission(uuid,text) to authenticated;

create or replace function app_private.has_unit_permission(target_unit uuid, required_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.role_assignments ra on ra.membership_id = m.id
    join public.roles r on r.id = ra.role_id and r.event_edition_id = m.event_edition_id
    where m.organizational_unit_id = target_unit
      and m.user_id = (select auth.uid())
      and m.is_active and (m.ends_at is null or m.ends_at > now())
      and r.permissions ? required_permission
  );
$$;
revoke all on function app_private.has_unit_permission(uuid,text) from public, anon;
grant execute on function app_private.has_unit_permission(uuid,text) to authenticated;

create or replace function app_private.is_active_unit_member(target_unit uuid, target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships target
    join public.organizational_units u on u.id = target.organizational_unit_id
    where target.organizational_unit_id = target_unit
      and target.user_id = target_user and target.is_active
      and (target.ends_at is null or target.ends_at > now())
      and (
        exists (select 1 from public.memberships actor
          where actor.organizational_unit_id = target_unit
            and actor.user_id = (select auth.uid()) and actor.is_active
            and (actor.ends_at is null or actor.ends_at > now()))
        or app_private.has_event_permission(u.event_edition_id, 'tasks.manage')
      )
  );
$$;
revoke all on function app_private.is_active_unit_member(uuid,uuid) from public, anon;
grant execute on function app_private.is_active_unit_member(uuid,uuid) to authenticated;

create index if not exists memberships_unit_user_active_idx
  on public.memberships (organizational_unit_id, user_id) where is_active;
create index if not exists role_assignments_role_membership_idx
  on public.role_assignments (role_id, membership_id);

-- Executive roles can manage the event setup. Committee leaders manage only their own unit.
update public.roles set permissions = permissions || '["organization.manage","members.manage","roles.manage"]'::jsonb
where name = 'Chairperson';
update public.roles set permissions = permissions || '["organization.manage","members.manage"]'::jsonb
where name = 'Vice Chairperson';
update public.roles set permissions = permissions || '["tasks.manage"]'::jsonb
where name in ('Chairperson', 'Vice Chairperson', 'Committee Head');
update public.roles set permissions = permissions || '["members.manage"]'::jsonb
where name in ('Committee Head','Departmental Coordinator');
update public.roles set permissions = permissions || '["tasks.manage"]'::jsonb
where name = 'Committee Head';
update public.roles set permissions = permissions || '["audit.read","projects.manage","tasks.read","members.read"]'::jsonb
where name in ('Chairperson', 'Vice Chairperson');

grant insert, update on public.organizational_units to authenticated;
grant insert, update, delete on public.memberships, public.role_assignments to authenticated;
grant insert, update, delete on public.roles to authenticated;
grant insert, update on public.milestones to authenticated;
grant insert, update, delete on public.task_dependencies to authenticated;

-- Restrict organization structure changes to users with explicit event/unit permission.
create policy "authorized users create organization units" on public.organizational_units
  for insert to authenticated with check (
    (parent_id is null and app_private.has_event_permission(event_edition_id, 'organization.manage'))
    or (parent_id is not null and app_private.has_unit_permission(parent_id, 'organization.manage'))
  );
create policy "authorized users update organization units" on public.organizational_units
  for update to authenticated
  using (app_private.has_unit_permission(id, 'organization.manage') or app_private.has_event_permission(event_edition_id, 'organization.manage'))
  with check (
    app_private.has_event_permission(event_edition_id, 'organization.manage')
    or (app_private.has_unit_permission(id, 'organization.manage')
      and parent_id is not null
      and app_private.has_unit_permission(parent_id, 'organization.manage'))
  );

drop policy if exists "members read memberships" on public.memberships;
create policy "authorized users read memberships" on public.memberships for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id)
  or app_private.has_event_permission(event_edition_id, 'members.read')
);
drop policy if exists "members read role assignments" on public.role_assignments;
create policy "authorized users read role assignments" on public.role_assignments for select to authenticated using (
  exists (select 1 from public.memberships m where m.id = membership_id
    and (app_private.is_unit_member(m.organizational_unit_id)
      or app_private.has_event_permission(m.event_edition_id, 'members.read')))
);
drop policy if exists "event members read projects" on public.projects;
create policy "unit members read projects" on public.projects for select to authenticated using (
  app_private.is_unit_member(owner_unit_id)
  or app_private.has_event_permission(event_edition_id, 'projects.manage')
);
drop policy if exists "event members read milestones" on public.milestones;
create policy "unit members read milestones" on public.milestones for select to authenticated using (
  exists (select 1 from public.projects p where p.id = milestones.project_id
    and (app_private.is_unit_member(p.owner_unit_id)
      or app_private.has_event_permission(milestones.event_edition_id, 'projects.manage')))
);
create policy "project managers create milestones" on public.milestones for insert to authenticated with check (
  exists (select 1 from public.projects p where p.id = milestones.project_id and p.event_edition_id = milestones.event_edition_id
    and (app_private.has_unit_permission(p.owner_unit_id, 'projects.manage')
      or app_private.has_event_permission(milestones.event_edition_id, 'projects.manage')))
);
create policy "project managers update milestones" on public.milestones for update to authenticated
  using (exists (select 1 from public.projects p where p.id = milestones.project_id
    and (app_private.has_unit_permission(p.owner_unit_id, 'projects.manage')
      or app_private.has_event_permission(milestones.event_edition_id, 'projects.manage'))))
  with check (exists (select 1 from public.projects p where p.id = milestones.project_id and p.event_edition_id = milestones.event_edition_id
    and (app_private.has_unit_permission(p.owner_unit_id, 'projects.manage')
      or app_private.has_event_permission(milestones.event_edition_id, 'projects.manage'))));
create policy "task managers read dependencies" on public.task_dependencies for select to authenticated using (
  exists (select 1 from public.tasks t where t.id = task_id
    and (app_private.is_unit_member(t.organizational_unit_id)
      or app_private.has_event_permission(t.event_edition_id, 'tasks.read')))
);
drop policy if exists "event members read dependencies" on public.task_dependencies;
create policy "task managers create dependencies" on public.task_dependencies for insert to authenticated with check (
  exists (select 1 from public.tasks t where t.id = task_id
    and (app_private.has_unit_permission(t.organizational_unit_id, 'tasks.manage')
      or app_private.has_event_permission(t.event_edition_id, 'tasks.manage')))
  and exists (select 1 from public.tasks blocked where blocked.id = depends_on_task_id
    and blocked.event_edition_id = (select t.event_edition_id from public.tasks t where t.id = task_id))
);
create policy "task managers update dependencies" on public.task_dependencies for update to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id
    and (app_private.has_unit_permission(t.organizational_unit_id, 'tasks.manage')
      or app_private.has_event_permission(t.event_edition_id, 'tasks.manage'))))
  with check (exists (select 1 from public.tasks t join public.tasks blocked on blocked.id = depends_on_task_id
    where t.id = task_id and blocked.event_edition_id = t.event_edition_id
      and (app_private.has_unit_permission(t.organizational_unit_id, 'tasks.manage')
        or app_private.has_event_permission(t.event_edition_id, 'tasks.manage'))));
create policy "task managers delete dependencies" on public.task_dependencies for delete to authenticated using (
  exists (select 1 from public.tasks t where t.id = task_id
    and (app_private.has_unit_permission(t.organizational_unit_id, 'tasks.manage')
      or app_private.has_event_permission(t.event_edition_id, 'tasks.manage')))
);

create or replace function app_private.validate_task_relations()
returns trigger language plpgsql security definer set search_path = '' as $$
declare project_event uuid; project_unit uuid; milestone_event uuid; milestone_project uuid;
begin
  if new.project_id is not null then
    select p.event_edition_id,p.owner_unit_id into project_event,project_unit from public.projects p where p.id=new.project_id;
    if not found or project_event is distinct from new.event_edition_id or project_unit is distinct from new.organizational_unit_id then
      raise exception 'Task project must belong to the task event and organizational unit' using errcode = '23514';
    end if;
  end if;
  if new.milestone_id is not null then
    select m.event_edition_id,m.project_id into milestone_event,milestone_project from public.milestones m where m.id=new.milestone_id;
    if not found or new.project_id is null or milestone_event is distinct from new.event_edition_id or milestone_project is distinct from new.project_id then
      raise exception 'Task milestone must belong to the selected task project' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_task_relations() from public, anon, authenticated;
create trigger validate_task_relations_on_insert
  before insert on public.tasks
  for each row execute function app_private.validate_task_relations();
create trigger validate_task_relations_on_update
  before update of project_id, milestone_id, event_edition_id, organizational_unit_id on public.tasks
  for each row execute function app_private.validate_task_relations();

create or replace function app_private.prevent_task_dependency_cycle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare same_event boolean; cycle_found boolean; excluded_task_id uuid; excluded_dep_id uuid;
begin
  if tg_op = 'UPDATE' then excluded_task_id := old.task_id; excluded_dep_id := old.depends_on_task_id; end if;
  select exists(select 1 from public.tasks a join public.tasks b on b.id=new.depends_on_task_id
    where a.id=new.task_id and a.event_edition_id=b.event_edition_id) into same_event;
  if not same_event then raise exception 'Task dependencies must stay within one event edition' using errcode = '23514'; end if;
  with recursive dependency_path(id) as (
    select new.depends_on_task_id
    union
    select d.depends_on_task_id from public.task_dependencies d join dependency_path p on d.task_id=p.id
    where excluded_task_id is null or d.task_id <> excluded_task_id or d.depends_on_task_id <> excluded_dep_id
  )
  select exists(select 1 from dependency_path where id=new.task_id) into cycle_found;
  if cycle_found then raise exception 'Task dependencies cannot contain a cycle' using errcode = '23514'; end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_task_dependency_cycle() from public, anon, authenticated;
create trigger prevent_task_dependency_cycle_before_write
  before insert or update on public.task_dependencies
  for each row execute function app_private.prevent_task_dependency_cycle();
drop policy if exists "event members read tasks" on public.tasks;
create policy "unit members read tasks" on public.tasks for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id)
  or app_private.has_event_permission(event_edition_id, 'tasks.read')
);
drop policy if exists "event members read task history" on public.task_status_history;
create policy "unit members read task history" on public.task_status_history for select to authenticated using (
  exists (select 1 from public.tasks t where t.id = task_id
    and (app_private.is_unit_member(t.organizational_unit_id)
      or app_private.has_event_permission(t.event_edition_id, 'tasks.read')))
);

create or replace function app_private.prevent_organization_cycle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare cycle_found boolean;
begin
  if new.parent_id is null then return new; end if;
  with recursive ancestors(id, parent_id) as (
    select u.id, u.parent_id from public.organizational_units u
    where u.id = new.parent_id and u.event_edition_id = new.event_edition_id
    union all
    select p.id, p.parent_id from public.organizational_units p
    join ancestors a on p.id = a.parent_id
    where p.event_edition_id = new.event_edition_id
  )
  select exists(select 1 from ancestors where id = new.id) into cycle_found;
  if cycle_found then raise exception 'Organizational hierarchy cannot contain a cycle' using errcode = '23514'; end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_organization_cycle() from public, anon, authenticated;
create trigger prevent_organization_cycle_on_insert
  before insert on public.organizational_units
  for each row execute function app_private.prevent_organization_cycle();
create trigger prevent_organization_cycle_on_parent_update
  before update of parent_id on public.organizational_units
  for each row execute function app_private.prevent_organization_cycle();

-- Membership and role assignments are managed by explicitly authorized leaders.
create policy "unit managers create memberships" on public.memberships
  for insert to authenticated with check (app_private.has_unit_permission(organizational_unit_id, 'members.manage') or app_private.has_event_permission(event_edition_id, 'members.manage'));
create policy "unit managers update memberships" on public.memberships
  for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id, 'members.manage') or app_private.has_event_permission(event_edition_id, 'members.manage'))
  with check (app_private.has_unit_permission(organizational_unit_id, 'members.manage') or app_private.has_event_permission(event_edition_id, 'members.manage'));
create policy "unit managers remove memberships" on public.memberships
  for delete to authenticated using (app_private.has_unit_permission(organizational_unit_id, 'members.manage') or app_private.has_event_permission(event_edition_id, 'members.manage'));

create policy "event managers create roles" on public.roles
  for insert to authenticated with check (app_private.has_event_permission(event_edition_id, 'roles.manage') and not is_system_role);
create policy "event managers update custom roles" on public.roles
  for update to authenticated
  using (app_private.has_event_permission(event_edition_id, 'roles.manage') and not is_system_role)
  with check (app_private.has_event_permission(event_edition_id, 'roles.manage') and not is_system_role);
create policy "event managers delete custom roles" on public.roles
  for delete to authenticated using (app_private.has_event_permission(event_edition_id, 'roles.manage') and not is_system_role);

create policy "unit managers assign roles" on public.role_assignments
  for insert to authenticated with check (
    exists (
      select 1 from public.memberships m join public.roles r on r.id = role_id
      where m.id = membership_id and m.event_edition_id = r.event_edition_id
        and (app_private.has_unit_permission(m.organizational_unit_id, 'members.manage') or app_private.has_event_permission(m.event_edition_id, 'members.manage'))
        and (
          app_private.has_event_permission(m.event_edition_id, 'roles.manage')
          or not (r.permissions ?| array['organization.manage','roles.manage','approvals.decide','event.read'])
        )
    )
  );
create policy "unit managers change role assignments" on public.role_assignments
  for update to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and (app_private.has_unit_permission(m.organizational_unit_id, 'members.manage') or app_private.has_event_permission(m.event_edition_id, 'members.manage'))))
  with check (
    exists (
      select 1 from public.memberships m join public.roles r on r.id = role_id
      where m.id = membership_id and m.event_edition_id = r.event_edition_id
        and (app_private.has_unit_permission(m.organizational_unit_id, 'members.manage') or app_private.has_event_permission(m.event_edition_id, 'members.manage'))
        and (
          app_private.has_event_permission(m.event_edition_id, 'roles.manage')
          or not (r.permissions ?| array['organization.manage','roles.manage','approvals.decide','event.read'])
        )
    )
  );
create policy "unit managers remove role assignments" on public.role_assignments
  for delete to authenticated using (
    exists (select 1 from public.memberships m where m.id = membership_id and (app_private.has_unit_permission(m.organizational_unit_id, 'members.manage') or app_private.has_event_permission(m.event_edition_id, 'members.manage')))
  );

-- A task owner and reviewer must be active members of the task's organizational unit.
drop policy if exists "unit members create tasks" on public.tasks;
create policy "unit members create tasks" on public.tasks for insert to authenticated with check (
  (app_private.has_unit_permission(organizational_unit_id, 'tasks.manage')
    or app_private.has_event_permission(event_edition_id, 'tasks.manage'))
  and (owner_id is null or app_private.is_active_unit_member(organizational_unit_id, owner_id))
  and (reviewer_id is null or app_private.is_active_unit_member(organizational_unit_id, reviewer_id))
);
drop policy if exists "unit members update tasks" on public.tasks;
create policy "unit members update tasks" on public.tasks for update to authenticated
  using (
    app_private.is_unit_member(organizational_unit_id)
    and (owner_id = (select auth.uid())
      or reviewer_id = (select auth.uid())
      or app_private.has_unit_permission(organizational_unit_id, 'tasks.manage')
      or app_private.has_event_permission(event_edition_id, 'tasks.manage'))
  )
  with check (
    app_private.is_unit_member(organizational_unit_id)
    and (owner_id = (select auth.uid())
      or reviewer_id = (select auth.uid())
      or app_private.has_unit_permission(organizational_unit_id, 'tasks.manage')
      or app_private.has_event_permission(event_edition_id, 'tasks.manage'))
    and (owner_id is null or app_private.is_active_unit_member(organizational_unit_id, owner_id))
    and (reviewer_id is null or app_private.is_active_unit_member(organizational_unit_id, reviewer_id))
  );

drop policy if exists "unit members create projects" on public.projects;
create policy "unit members create projects" on public.projects for insert to authenticated with check (
  app_private.has_unit_permission(owner_unit_id, 'projects.manage')
  or app_private.has_event_permission(event_edition_id, 'projects.manage')
);
drop policy if exists "unit members update projects" on public.projects;
create policy "unit members update projects" on public.projects for update to authenticated
  using (app_private.has_unit_permission(owner_unit_id, 'projects.manage') or app_private.has_event_permission(event_edition_id, 'projects.manage'))
  with check (app_private.has_unit_permission(owner_unit_id, 'projects.manage') or app_private.has_event_permission(event_edition_id, 'projects.manage'));

create or replace function app_private.enforce_task_transition()
returns trigger language plpgsql set search_path = '' as $$
declare allowed boolean := false;
begin
  if old.status = new.status then return new; end if;
  if old.status = 'draft' and new.status in ('assigned','cancelled') then allowed := true;
  elsif old.status = 'assigned' and new.status in ('in_progress','blocked','on_hold','completed','cancelled') then allowed := true;
  elsif old.status = 'in_progress' and new.status in ('submitted_for_review','blocked','on_hold','completed','cancelled') then allowed := true;
  elsif old.status = 'submitted_for_review' and new.status in ('approved','changes_requested') then allowed := true;
  elsif old.status = 'approved' and new.status in ('completed','reopened') then allowed := true;
  elsif old.status = 'changes_requested' and new.status in ('in_progress','cancelled') then allowed := true;
  elsif old.status = 'blocked' and new.status in ('in_progress','on_hold','cancelled') then allowed := true;
  elsif old.status = 'on_hold' and new.status in ('in_progress','cancelled') then allowed := true;
  elsif old.status = 'completed' and new.status = 'reopened' then allowed := true;
  elsif old.status = 'reopened' and new.status in ('in_progress','blocked','cancelled') then allowed := true;
  end if;
  if not allowed then raise exception 'Task status transition is not allowed' using errcode = '23514'; end if;
  if new.status = 'completed' and new.requires_review and old.status <> 'approved' then
    raise exception 'This task requires reviewer approval before completion' using errcode = '23514';
  end if;
  if new.status = 'submitted_for_review' and (not new.requires_review or new.reviewer_id is null) then
    raise exception 'Configure a reviewer before submitting this task' using errcode = '23514';
  end if;
  if new.status in ('approved','changes_requested') and old.reviewer_id is distinct from (select auth.uid()) then
    raise exception 'Only the assigned reviewer can decide this submission' using errcode = '42501';
  end if;
  if new.status in ('in_progress','submitted_for_review','completed') and old.owner_id is distinct from (select auth.uid())
      and not app_private.has_unit_permission(old.organizational_unit_id, 'tasks.manage')
      and not app_private.has_event_permission(old.event_edition_id, 'tasks.manage')
      and not (new.status = 'completed' and old.status = 'approved' and old.reviewer_id = (select auth.uid())) then
    raise exception 'Only the task owner or authorized unit lead can advance this task' using errcode = '42501';
  end if;
  if new.status = 'completed' then new.completed_at := coalesce(new.completed_at, now()); new.progress := 100; end if;
  if new.status = 'reopened' then new.completed_at := null; end if;
  return new;
end;
$$;
revoke all on function app_private.enforce_task_transition() from public, anon, authenticated;
create trigger enforce_task_transition_before_update
  before update of status on public.tasks
  for each row execute function app_private.enforce_task_transition();

create or replace function app_private.guard_task_update_actor()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.owner_id = (select auth.uid())
    or app_private.has_unit_permission(old.organizational_unit_id, 'tasks.manage')
    or app_private.has_event_permission(old.event_edition_id, 'tasks.manage') then
    return new;
  end if;
  if old.reviewer_id = (select auth.uid())
    and old.status = 'submitted_for_review'
    and new.status in ('approved','changes_requested')
    and (to_jsonb(new) - array['status','updated_at']) is not distinct from (to_jsonb(old) - array['status','updated_at']) then
    return new;
  end if;
  raise exception 'Only the owner, reviewer, or authorized unit lead can update this task' using errcode = '42501';
end;
$$;
revoke all on function app_private.guard_task_update_actor() from public, anon, authenticated;
create trigger guard_task_update_actor_before_write
  before update on public.tasks
  for each row execute function app_private.guard_task_update_actor();

-- Notify the owner when assigned and the reviewer when a submission is ready.
create or replace function app_private.notify_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.owner_id is not null then
      insert into public.notifications (event_edition_id, recipient_id, title, body, href)
      values (new.event_edition_id, new.owner_id, 'Task assigned to you', new.title, '/tasks');
    end if;
    return new;
  end if;
  if new.owner_id is not null and old.owner_id is distinct from new.owner_id then
    insert into public.notifications (event_edition_id, recipient_id, title, body, href)
    values (new.event_edition_id, new.owner_id, 'Task assigned to you', new.title, '/tasks');
  end if;
  if new.status = 'submitted_for_review' and old.status is distinct from new.status and new.reviewer_id is not null then
    insert into public.notifications (event_edition_id, recipient_id, title, body, href)
    values (new.event_edition_id, new.reviewer_id, 'Task ready for review', new.title, '/tasks');
  end if;
  return new;
end;
$$;
revoke all on function app_private.notify_task_change() from public, anon, authenticated;
create trigger notify_task_change_after_write
  after insert or update on public.tasks
  for each row execute function app_private.notify_task_change();

create or replace function app_private.audit_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare action_name text; previous jsonb; next_state jsonb;
begin
  if tg_op = 'INSERT' then
    action_name := 'created';
    next_state := jsonb_build_object('title',new.title,'status',new.status,'owner_id',new.owner_id,'due_on',new.due_on,'priority',new.priority);
    insert into public.task_status_history (task_id, from_status, to_status, changed_by, note)
    values (new.id, null, new.status, (select auth.uid()), 'Task created');
    insert into public.audit_logs (event_edition_id, actor_id, entity_type, entity_id, action, new_state)
    values (new.event_edition_id, (select auth.uid()), 'task', new.id::text, action_name, next_state);
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.task_status_history (task_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, (select auth.uid()));
  end if;
  previous := jsonb_build_object('title',old.title,'status',old.status,'owner_id',old.owner_id,'due_on',old.due_on,'priority',old.priority,'progress',old.progress);
  next_state := jsonb_build_object('title',new.title,'status',new.status,'owner_id',new.owner_id,'due_on',new.due_on,'priority',new.priority,'progress',new.progress);
  if previous is distinct from next_state then
    insert into public.audit_logs (event_edition_id, actor_id, entity_type, entity_id, action, previous_state, new_state)
    values (new.event_edition_id, (select auth.uid()), 'task', new.id::text,
      case when old.status is distinct from new.status then 'status_changed' else 'updated' end,
      previous, next_state);
  end if;
  return new;
end;
$$;
revoke all on function app_private.audit_task_change() from public, anon, authenticated;

create or replace function app_private.audit_scoped_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_data jsonb; new_data jsonb; row_id text; event_id uuid; action_name text;
begin
  if tg_op = 'DELETE' then old_data := to_jsonb(old); new_data := null; row_id := coalesce(old_data->>'id',old_data->>'membership_id');
  else new_data := to_jsonb(new); old_data := case when tg_op='UPDATE' then to_jsonb(old) else null end; row_id := coalesce(new_data->>'id',new_data->>'membership_id');
  end if;
  event_id := coalesce((new_data->>'event_edition_id')::uuid,(old_data->>'event_edition_id')::uuid);
  if tg_table_name = 'role_assignments' then
    row_id := coalesce(new_data->>'membership_id',old_data->>'membership_id') || ':' || coalesce(new_data->>'role_id',old_data->>'role_id');
    select m.event_edition_id into event_id from public.memberships m
      where m.id = coalesce((new_data->>'membership_id')::uuid,(old_data->>'membership_id')::uuid);
  end if;
  action_name := lower(tg_op);
  if tg_op='UPDATE' and old_data is not distinct from new_data then return new; end if;
  insert into public.audit_logs (event_edition_id, actor_id, entity_type, entity_id, action, previous_state, new_state)
  values (event_id,(select auth.uid()),tg_argv[0],row_id,action_name,old_data,new_data);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function app_private.audit_scoped_row_change() from public, anon, authenticated;
create trigger audit_project_changes after insert or update or delete on public.projects
  for each row execute function app_private.audit_scoped_row_change('project');
create trigger audit_milestone_changes after insert or update or delete on public.milestones
  for each row execute function app_private.audit_scoped_row_change('milestone');
create trigger audit_organization_changes after insert or update or delete on public.organizational_units
  for each row execute function app_private.audit_scoped_row_change('organizational_unit');
create trigger audit_membership_changes after insert or update or delete on public.memberships
  for each row execute function app_private.audit_scoped_row_change('membership');
create trigger audit_role_assignment_changes after insert or update or delete on public.role_assignments
  for each row execute function app_private.audit_scoped_row_change('role_assignment');

drop policy if exists "event executive audit readers" on public.audit_logs;
create policy "event executive audit readers" on public.audit_logs for select to authenticated using (
  actor_id = (select auth.uid()) or app_private.has_event_permission(event_edition_id, 'audit.read')
);

-- Keep audit history append-only for API roles.
revoke update, delete, truncate on public.audit_logs from anon, authenticated;
