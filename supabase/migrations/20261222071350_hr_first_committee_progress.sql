-- Publish safe, committee-level progress measures to committee heads and executive officers.
-- The RPC intentionally omits task titles, report text, volunteer contact details, and risk descriptions.
-- Event-wide permissions apply only to Executive Committee memberships. Other roles keep unit scope.
create or replace function app_private.has_event_permission(target_event uuid, required_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships member
    join public.organizational_units unit
      on unit.id = member.organizational_unit_id
      and unit.event_edition_id = member.event_edition_id
      and unit.unit_type = 'executive'
    join public.role_assignments assignment on assignment.membership_id = member.id
    join public.roles role on role.id = assignment.role_id and role.event_edition_id = member.event_edition_id
    where member.event_edition_id = target_event
      and member.user_id = (select auth.uid())
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
      and role.permissions ? required_permission
  );
$$;
revoke all on function app_private.has_event_permission(uuid,text) from public, anon;
grant execute on function app_private.has_event_permission(uuid,text) to authenticated;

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
  join public.roles assigned_role on assigned_role.id = assignment.role_id and assigned_role.event_edition_id = membership_row.event_edition_id
  where membership_row.user_id = (select auth.uid())
    and membership_row.is_active
    and (membership_row.ends_at is null or membership_row.ends_at > now())
    and (
      (assigned_role.name = 'Committee Head' and member_unit.unit_type = 'committee')
      or (assigned_role.name in ('Chairperson', 'Vice Chairperson', 'Executive Officer') and member_unit.unit_type = 'executive')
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
  coalesce(members.active_member_count, 0)::integer as active_member_count,
  coalesce(volunteers.active_volunteer_count, 0)::integer as active_volunteer_count,
  coalesce(tasks.active_task_count, 0)::integer as active_task_count,
  coalesce(tasks.completed_task_count, 0)::integer as completed_task_count,
  coalesce(tasks.overdue_task_count, 0)::integer as overdue_task_count,
  coalesce(tasks.blocked_task_count, 0)::integer as blocked_task_count,
  coalesce(requests.open_request_count, 0)::integer as open_request_count,
  reports.latest_report_on,
  reports.latest_report_status
from (
  select distinct event_edition_id, committee_unit_id, committee_name
  from committee_tree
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

-- PostgREST reaches this invoker wrapper; privileged reads stay in the unexposed schema.
create or replace function public.get_committee_progress_summary()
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
language sql
security invoker
set search_path = ''
as $$
  select * from app_private.get_committee_progress_summary();
$$;
revoke all on function public.get_committee_progress_summary() from public, anon;
grant execute on function public.get_committee_progress_summary() to authenticated;
