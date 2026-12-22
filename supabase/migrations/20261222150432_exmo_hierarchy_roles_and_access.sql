-- EXMO hierarchy roles and scoped access.
-- A committee leader inherits unit permissions down to its own subcommittees.
-- Subcommittee leaders do not gain access to parent units or sibling teams.

begin;

with role_catalog(name, description, permissions) as (
  values
    ('Chairperson', 'Strategic event leadership.', '["event.read","reports.read","approvals.decide","organization.manage","members.manage","members.read","roles.manage","tasks.read","tasks.manage","audit.read","projects.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.review","reports.manage","risks.read","risks.manage","budget.read","budget.manage","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.manage","post_event.review","exports.read","event.archive","people.manage"]'::jsonb),
    ('Vice Chairperson', 'University-wide operational coordination.', '["event.read","tasks.read","tasks.manage","risks.read","requests.coordinate","organization.manage","members.manage","members.read","audit.read","projects.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.read","reports.review","reports.manage","risks.manage","budget.read","budget.manage","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.manage","post_event.review","exports.read","people.manage"]'::jsonb),
    ('Executive Officer', 'Documentation, updates, and alignment across committees.', '["event.read","reports.read","reports.review","requests.read","tasks.read","members.read","audit.read","meetings.read","meetings.manage","risks.read","budget.read","departments.read"]'::jsonb),
    ('Committee Head', 'Leads a main committee and its subcommittees.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","meetings.manage","meetings.read","requests.manage","requests.review","reports.submit","reports.review","risks.manage","budget.read","departments.read","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","post_event.contribute","exports.read"]'::jsonb),
    ('Assistant Committee Head', 'Supports the main committee head and coordinates unit work.', '["unit.read","tasks.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","requests.read","risks.create","meetings.manage","meetings.read"]'::jsonb),
    ('Executive Committee Representative (ECR)', 'Represents an assigned main committee in executive coordination. Cross-committee progress is aggregate-only.', '["unit.read","tasks.read","reports.read","requests.read","meetings.read","members.read","departments.read"]'::jsonb),
    ('Programme Head', 'Leads programme responsibilities in Programme & Logistics.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.review","requests.manage","requests.review","risks.manage","eventprep.manage","meetings.manage","meetings.read"]'::jsonb),
    ('Programme Assistant Head', 'Supports programme planning and assigned programme work.', '["unit.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","requests.read","risks.create","eventprep.manage","meetings.manage","meetings.read"]'::jsonb),
    ('Logistics Head', 'Leads logistics responsibilities in Programme & Logistics.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.review","requests.manage","requests.review","risks.manage","eventprep.manage","operations.manage","incidents.manage","incidents.report","announcements.publish","meetings.manage","meetings.read"]'::jsonb),
    ('Logistics Assistant Head', 'Supports logistics and assigned operations work.', '["unit.read","tasks.manage","members.read","members.manage","people.manage","reports.submit","requests.read","risks.create","eventprep.manage","operations.manage","incidents.report","meetings.manage","meetings.read"]'::jsonb),
    ('Subcommittee Lead', 'Leads a subcommittee and its progress updates.', '["unit.read","unit.manage","projects.manage","tasks.manage","members.manage","members.read","people.manage","reports.submit","reports.review","risks.create","requests.read","meetings.manage","meetings.read"]'::jsonb),
    ('Assistant Subcommittee Lead', 'Supports the subcommittee lead and coordinates assigned responsibilities.', '["unit.read","tasks.manage","members.read","people.manage","reports.submit","risks.create","requests.read","meetings.manage","meetings.read"]'::jsonb),
    ('Subcommittee Member', 'Contributes to assigned subcommittee work.', '["unit.read","tasks.update","requests.read","risks.create","incidents.report","meetings.read"]'::jsonb),
    ('Committee Member', 'Contributes to assigned committee responsibilities.', '["unit.read","tasks.update","requests.read","reports.submit","risks.create","incidents.report","meetings.read"]'::jsonb),
    ('Faculty Coordinator', 'Coordinates faculty-level organizational work.', '["department.read","department.manage","members.read","people.manage","reports.submit","requests.create","meetings.read"]'::jsonb),
    ('Department Coordinator', 'Coordinates a department and its event representatives.', '["department.read","department.manage","members.read","people.manage","reports.submit","requests.create","meetings.read"]'::jsonb),
    ('Departmental OC Head', 'Leads a departmental organizing committee.', '["department.read","department.manage","members.manage","people.manage","tasks.manage","reports.submit","reports.review","requests.create","requests.read","risks.create","incidents.report","meetings.manage","meetings.read"]'::jsonb),
    ('Departmental OC Member', 'Contributes to a departmental organizing committee.', '["department.read","tasks.update","requests.create","requests.read","risks.create","incidents.report","meetings.read"]'::jsonb),
    ('Departmental Coordinator', 'Coordinates a departmental organizing committee.', '["department.read","department.manage","members.manage","members.read","people.manage","reports.submit","reports.review","requests.create","requests.manage","requests.review","risks.manage","budget.read","post_event.contribute","exports.read","meetings.manage","meetings.read"]'::jsonb)
)
insert into public.roles (event_edition_id, name, description, permissions, is_system_role)
select edition.id, catalog.name, catalog.description, catalog.permissions, true
from public.event_editions edition
cross join role_catalog catalog
where not edition.is_archived
on conflict (event_edition_id, name) do update
set description = excluded.description,
    permissions = excluded.permissions,
    is_system_role = true;

-- ECRs are attached to their main committee. They can compare the same
-- aggregate committee scorecards as heads without gaining access to report text.
create or replace function app_private.get_committee_progress_summary()
returns table (
  event_edition_id uuid,
  committee_unit_id uuid,
  committee_name text,
  active_member_count integer,
  active_volunteer_count integer,
  task_count integer,
  completed_task_count integer,
  overdue_task_count integer,
  blocked_task_count integer,
  open_request_count integer,
  latest_report_on date,
  latest_report_status text
)
language sql stable security definer set search_path = '' as $$
with recursive authorized_events as (
  select distinct membership_row.event_edition_id
  from public.memberships membership_row
  join public.organizational_units member_unit
    on member_unit.id = membership_row.organizational_unit_id
    and member_unit.event_edition_id = membership_row.event_edition_id
  join public.role_assignments assignment on assignment.membership_id = membership_row.id
  join public.roles assigned_role
    on assigned_role.id = assignment.role_id
    and assigned_role.event_edition_id = membership_row.event_edition_id
  where membership_row.user_id = (select auth.uid())
    and membership_row.is_active
    and (membership_row.ends_at is null or membership_row.ends_at > now())
    and (
      (assigned_role.name in ('Committee Head', 'Executive Committee Representative (ECR)')
        and member_unit.unit_type = 'committee')
      or (assigned_role.name in ('Chairperson', 'Vice Chairperson', 'Executive Officer')
        and member_unit.unit_type = 'executive')
    )
), committee_tree as (
  select committee.event_edition_id, committee.id as committee_unit_id,
    committee.id as organizational_unit_id, committee.name as committee_name,
    array[committee.id]::uuid[] as path
  from public.organizational_units committee
  join authorized_events event on event.event_edition_id = committee.event_edition_id
  join public.event_editions edition on edition.id = committee.event_edition_id
  where committee.unit_type = 'committee' and committee.is_active and not edition.is_archived

  union all

  select tree.event_edition_id, tree.committee_unit_id,
    child.id as organizational_unit_id, tree.committee_name, tree.path || child.id
  from committee_tree tree
  join public.organizational_units child
    on child.parent_id = tree.organizational_unit_id
    and child.event_edition_id = tree.event_edition_id
  where child.is_active and not child.id = any(tree.path)
)
select
  committee.event_edition_id,
  committee.committee_unit_id,
  committee.committee_name,
  coalesce(members.active_member_count, 0)::integer,
  coalesce(volunteers.active_volunteer_count, 0)::integer,
  coalesce(tasks.active_task_count, 0)::integer,
  coalesce(tasks.completed_task_count, 0)::integer,
  coalesce(tasks.overdue_task_count, 0)::integer,
  coalesce(tasks.blocked_task_count, 0)::integer,
  coalesce(requests.open_request_count, 0)::integer,
  reports.latest_report_on,
  reports.latest_report_status
from (
  select distinct event_edition_id, committee_unit_id, committee_name from committee_tree
) committee
left join lateral (
  select count(distinct member.user_id)::integer as active_member_count
  from committee_tree unit
  join public.memberships member
    on member.organizational_unit_id = unit.organizational_unit_id
    and member.event_edition_id = unit.event_edition_id
    and member.is_active
    and (member.ends_at is null or member.ends_at > now())
  where unit.event_edition_id = committee.event_edition_id
    and unit.committee_unit_id = committee.committee_unit_id
) members on true
left join lateral (
  select count(distinct volunteer.id)::integer as active_volunteer_count
  from committee_tree unit
  join public.volunteer_profiles volunteer
    on volunteer.organizational_unit_id = unit.organizational_unit_id
    and volunteer.event_edition_id = unit.event_edition_id
    and volunteer.is_active
  where unit.event_edition_id = committee.event_edition_id
    and unit.committee_unit_id = committee.committee_unit_id
) volunteers on true
left join lateral (
  select
    (count(*) filter (where task.status not in ('draft', 'cancelled')))::integer as active_task_count,
    (count(*) filter (where task.status in ('completed', 'approved')))::integer as completed_task_count,
    (count(*) filter (where task.status not in ('draft', 'completed', 'approved', 'cancelled') and task.due_on < current_date))::integer as overdue_task_count,
    (count(*) filter (where task.status = 'blocked'))::integer as blocked_task_count
  from committee_tree unit
  join public.tasks task
    on task.organizational_unit_id = unit.organizational_unit_id
    and task.event_edition_id = unit.event_edition_id
  where unit.event_edition_id = committee.event_edition_id
    and unit.committee_unit_id = committee.committee_unit_id
) tasks on true
left join lateral (
  select count(distinct request.id)::integer as open_request_count
  from public.coordination_requests request
  where request.event_edition_id = committee.event_edition_id
    and request.status not in ('draft', 'completed', 'rejected', 'cancelled')
    and exists (
      select 1 from committee_tree unit
      where unit.event_edition_id = committee.event_edition_id
        and unit.committee_unit_id = committee.committee_unit_id
        and (unit.organizational_unit_id = request.requesting_unit_id
          or unit.organizational_unit_id = request.receiving_unit_id)
    )
) requests on true
left join lateral (
  select report.period_end as latest_report_on, report.status as latest_report_status
  from public.weekly_reports report
  where report.event_edition_id = committee.event_edition_id
    and report.status in ('submitted', 'reviewed')
    and exists (
      select 1 from committee_tree unit
      where unit.event_edition_id = committee.event_edition_id
        and unit.committee_unit_id = committee.committee_unit_id
        and unit.organizational_unit_id = report.organizational_unit_id
    )
  order by report.period_end desc, report.submitted_at desc, report.id
  limit 1
) reports on true
order by committee.committee_name;
$$;
revoke all on function app_private.get_committee_progress_summary() from public, anon;
grant execute on function app_private.get_committee_progress_summary() to authenticated;

create or replace function app_private.get_committee_volunteer_summary()
returns table (event_edition_id uuid, committee_unit_id uuid, active_volunteer_count integer)
language sql stable security definer set search_path = '' as $$
with recursive authorized_events as (
  select distinct member.event_edition_id
  from public.memberships member
  join public.organizational_units member_unit
    on member_unit.id = member.organizational_unit_id
    and member_unit.event_edition_id = member.event_edition_id
  join public.role_assignments assignment on assignment.membership_id = member.id
  join public.roles role
    on role.id = assignment.role_id
    and role.event_edition_id = member.event_edition_id
  where member.user_id = (select auth.uid())
    and member.is_active
    and (member.ends_at is null or member.ends_at > now())
    and (
      (role.name in ('Committee Head', 'Executive Committee Representative (ECR)')
        and member_unit.unit_type = 'committee')
      or (role.name in ('Chairperson', 'Vice Chairperson', 'Executive Officer')
        and member_unit.unit_type = 'executive')
    )
), committee_tree as (
  select committee.event_edition_id, committee.id as committee_unit_id,
    committee.id as organizational_unit_id, array[committee.id]::uuid[] as path
  from public.organizational_units committee
  join authorized_events event on event.event_edition_id = committee.event_edition_id
  join public.event_editions edition on edition.id = committee.event_edition_id
  where committee.unit_type = 'committee' and committee.is_active and not edition.is_archived

  union all

  select tree.event_edition_id, tree.committee_unit_id,
    child.id as organizational_unit_id, tree.path || child.id
  from committee_tree tree
  join public.organizational_units child
    on child.parent_id = tree.organizational_unit_id
    and child.event_edition_id = tree.event_edition_id
  where child.is_active and not child.id = any(tree.path)
), committees as (
  select distinct event_edition_id, committee_unit_id from committee_tree
)
select committee.event_edition_id, committee.committee_unit_id,
  coalesce(volunteers.active_count, 0)::integer
from committees committee
left join lateral (
  select count(distinct volunteer.id)::integer as active_count
  from public.volunteer_profiles volunteer
  where volunteer.event_edition_id = committee.event_edition_id
    and volunteer.is_active
    and (
      exists (
        select 1 from committee_tree unit
        where unit.event_edition_id = committee.event_edition_id
          and unit.committee_unit_id = committee.committee_unit_id
          and unit.organizational_unit_id = volunteer.organizational_unit_id
      )
      or exists (
        select 1
        from public.volunteer_unit_assignments assigned
        join committee_tree unit
          on unit.event_edition_id = assigned.event_edition_id
          and unit.organizational_unit_id = assigned.organizational_unit_id
        where assigned.volunteer_profile_id = volunteer.id
          and assigned.event_edition_id = committee.event_edition_id
          and unit.committee_unit_id = committee.committee_unit_id
          and assigned.status = 'active'
          and assigned.starts_on <= current_date
          and (assigned.ends_on is null or assigned.ends_on >= current_date)
      )
    )
) volunteers on true
order by committee.committee_unit_id;
$$;
revoke all on function app_private.get_committee_volunteer_summary() from public, anon;
grant execute on function app_private.get_committee_volunteer_summary() to authenticated;

-- Extend unit permissions from a parent to its descendants only.
create or replace function app_private.has_unit_permission(target_unit uuid, required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive target_ancestors as (
    select unit.id, unit.parent_id, unit.event_edition_id
    from public.organizational_units unit
    where unit.id = target_unit and unit.is_active

    union all

    select parent.id, parent.parent_id, parent.event_edition_id
    from public.organizational_units parent
    join target_ancestors child
      on child.parent_id = parent.id
      and child.event_edition_id = parent.event_edition_id
    where parent.is_active
  )
  select exists (
    select 1
    from target_ancestors scope
    join public.memberships member
      on member.organizational_unit_id = scope.id
      and member.event_edition_id = scope.event_edition_id
    join public.role_assignments assignment on assignment.membership_id = member.id
    join public.roles role
      on role.id = assignment.role_id
      and role.event_edition_id = member.event_edition_id
    where member.user_id = (select auth.uid())
      and (select auth.uid()) is not null
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
      and role.permissions ? required_permission
  );
$$;
revoke all on function app_private.has_unit_permission(uuid, text) from public, anon;
grant execute on function app_private.has_unit_permission(uuid, text) to authenticated;

create or replace function app_private.has_parent_unit_permission(target_unit uuid, required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive target_parents as (
    select parent.id, parent.parent_id, parent.event_edition_id
    from public.organizational_units unit
    join public.organizational_units parent
      on parent.id = unit.parent_id
      and parent.event_edition_id = unit.event_edition_id
    where unit.id = target_unit and unit.is_active and parent.is_active

    union all

    select parent.id, parent.parent_id, parent.event_edition_id
    from public.organizational_units parent
    join target_parents child
      on child.parent_id = parent.id
      and child.event_edition_id = parent.event_edition_id
    where parent.is_active
  )
  select exists (
    select 1
    from target_parents scope
    join public.memberships member
      on member.organizational_unit_id = scope.id
      and member.event_edition_id = scope.event_edition_id
    join public.role_assignments assignment on assignment.membership_id = member.id
    join public.roles role
      on role.id = assignment.role_id
      and role.event_edition_id = member.event_edition_id
    where member.user_id = (select auth.uid())
      and (select auth.uid()) is not null
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
      and role.permissions ? required_permission
  );
$$;
revoke all on function app_private.has_parent_unit_permission(uuid, text) from public, anon;
grant execute on function app_private.has_parent_unit_permission(uuid, text) to authenticated;

-- System roles can only be placed on the unit type their title represents.
-- Custom roles are supported for event role managers and still require an
-- explicit roles.manage grant to assign.
create or replace function app_private.role_matches_unit(target_unit uuid, target_role uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizational_units unit
    join public.roles role
      on role.id = target_role
      and role.event_edition_id = unit.event_edition_id
    where unit.id = target_unit
      and (select auth.uid()) is not null
      and unit.is_active
      and (
        not role.is_system_role
        or case unit.unit_type
          when 'executive' then role.name in ('Chairperson', 'Vice Chairperson', 'Executive Officer')
          when 'committee' then role.name in (
            'Committee Head', 'Assistant Committee Head', 'Executive Committee Representative (ECR)',
            'Programme Head', 'Programme Assistant Head', 'Logistics Head', 'Logistics Assistant Head',
            'Committee Member'
          )
          when 'subcommittee' then role.name in (
            'Subcommittee Lead', 'Assistant Subcommittee Lead', 'Subcommittee Member', 'Committee Member'
          )
          when 'faculty' then role.name = 'Faculty Coordinator'
          when 'department' then role.name = 'Department Coordinator'
          when 'departmental_oc' then role.name in (
            'Departmental Coordinator', 'Departmental OC Head', 'Departmental OC Member'
          )
          else false
        end
      )
  );
$$;
revoke all on function app_private.role_matches_unit(uuid, uuid) from public, anon;
grant execute on function app_private.role_matches_unit(uuid, uuid) to authenticated;

-- Event role managers may assign any matching standard or custom role. Unit
-- managers may assign only operational roles within their own unit subtree.
create or replace function app_private.can_assign_role(target_membership uuid, target_role uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships member
    join public.organizational_units unit
      on unit.id = member.organizational_unit_id
      and unit.event_edition_id = member.event_edition_id
    join public.roles role
      on role.id = target_role
      and role.event_edition_id = member.event_edition_id
    where member.id = target_membership
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
      and app_private.role_matches_unit(unit.id, role.id)
      and (
        app_private.has_event_permission(member.event_edition_id, 'roles.manage')
        or (
          role.is_system_role
          and app_private.has_unit_permission(unit.id, 'members.manage')
          and case unit.unit_type
            when 'committee' then role.name in (
              'Assistant Committee Head', 'Executive Committee Representative (ECR)',
              'Programme Head', 'Programme Assistant Head', 'Logistics Head',
              'Logistics Assistant Head', 'Committee Member'
            )
            when 'subcommittee' then (
              (role.name = 'Subcommittee Lead'
                and app_private.has_parent_unit_permission(unit.id, 'members.manage'))
              or (role.name in ('Assistant Subcommittee Lead', 'Subcommittee Member')
                and app_private.has_unit_permission(unit.id, 'members.manage'))
            )
            when 'departmental_oc' then role.name = 'Departmental OC Member'
            else false
          end
        )
      )
  ) and (select auth.uid()) is not null;
$$;
revoke all on function app_private.can_assign_role(uuid, uuid) from public, anon;
grant execute on function app_private.can_assign_role(uuid, uuid) to authenticated;

-- Managers can see membership and role records for their own descendant units.
drop policy if exists "authorized users read memberships" on public.memberships;
create policy "authorized users read memberships" on public.memberships
  for select to authenticated using (
    app_private.is_unit_member(organizational_unit_id)
    or app_private.has_unit_permission(organizational_unit_id, 'members.read')
    or app_private.has_unit_permission(organizational_unit_id, 'members.manage')
    or app_private.has_event_permission(event_edition_id, 'members.read')
    or app_private.has_event_permission(event_edition_id, 'members.manage')
  );

drop policy if exists "authorized users read role assignments" on public.role_assignments;
create policy "authorized users read role assignments" on public.role_assignments
  for select to authenticated using (
    exists (
      select 1 from public.memberships member
      where member.id = membership_id
        and (
          app_private.is_unit_member(member.organizational_unit_id)
          or app_private.has_unit_permission(member.organizational_unit_id, 'members.read')
          or app_private.has_unit_permission(member.organizational_unit_id, 'members.manage')
          or app_private.has_event_permission(member.event_edition_id, 'members.read')
          or app_private.has_event_permission(member.event_edition_id, 'members.manage')
        )
    )
  );

drop policy if exists "unit managers assign roles" on public.role_assignments;
drop policy if exists "unit managers change role assignments" on public.role_assignments;
drop policy if exists "authorized leaders assign matching roles" on public.role_assignments;
drop policy if exists "authorized leaders change matching roles" on public.role_assignments;
revoke update on public.role_assignments from authenticated;
create policy "authorized leaders assign matching roles" on public.role_assignments
  for insert to authenticated
  with check (
    assigned_by = (select auth.uid())
    and app_private.can_assign_role(membership_id, role_id)
  );

commit;
