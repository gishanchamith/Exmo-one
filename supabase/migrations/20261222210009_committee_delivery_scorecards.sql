begin;

-- Compare main committees using a single rollup over each active branch.
create function app_private.get_committee_delivery_summary(target_event uuid)
returns table (
  committee_unit_id uuid, committee_name text, my_committee boolean,
  active_member_count integer, active_volunteer_count integer,
  task_count integer, completed_task_count integer, overdue_task_count integer, blocked_task_count integer,
  milestone_count integer, completed_milestone_count integer, overdue_milestone_count integer,
  open_request_count integer, latest_report_on date, latest_report_status text
)
language sql stable security definer set search_path = '' as $$
with recursive viewer as (
  select m.id, m.organizational_unit_id as unit_id, u.unit_type
  from public.memberships m
  join public.organizational_units u on u.id=m.organizational_unit_id and u.is_active
  join public.event_editions e on e.id=m.event_edition_id and not e.is_archived
  where m.event_edition_id=target_event and m.user_id=(select auth.uid())
    and m.is_active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())
), comparison_access as (
  select 1 from viewer v
  join public.role_assignments a on a.membership_id=v.id
  join public.roles r on r.id=a.role_id and r.event_edition_id=target_event
  where (v.unit_type='executive' and r.name in ('Chairperson','Vice Chairperson','Executive Officer'))
     or (v.unit_type='committee' and r.name in (
       'Committee Head','Assistant Committee Head','Programme Head','Programme Assistant Head',
       'Logistics Head','Logistics Assistant Head','Executive Committee Representative (ECR)'
     ))
), tree(root_id, root_name, unit_id, path) as (
  select u.id,u.name,u.id,array[u.id]
  from public.organizational_units u
  where u.event_edition_id=target_event and u.unit_type='committee' and u.is_active
    and exists(select 1 from viewer)
  union all
  select t.root_id,t.root_name,u.id,t.path||u.id
  from tree t join public.organizational_units u on u.parent_id=t.unit_id
  where u.event_edition_id=target_event and u.is_active and not u.id=any(t.path)
), branches as (
  select t.root_id,t.root_name,array_agg(t.unit_id) as unit_ids,
    bool_or(t.unit_id in (select unit_id from viewer)) as my_committee
  from tree t
  group by t.root_id,t.root_name
)
select b.root_id,b.root_name,b.my_committee,
  people.total, volunteers.total, tasks.total,tasks.completed,tasks.overdue,tasks.blocked,
  milestones.total,milestones.completed,milestones.overdue,requests.total,report.period_end,report.status
from branches b
cross join lateral (
  select count(distinct m.user_id)::integer as total from public.memberships m
  where m.event_edition_id=target_event and m.organizational_unit_id=any(b.unit_ids)
    and m.is_active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())
) people
cross join lateral (
  select count(*)::integer as total from public.volunteer_profiles v
  where v.event_edition_id=target_event and v.is_active and (
    v.organizational_unit_id=any(b.unit_ids) or exists (
      select 1 from public.volunteer_unit_assignments a
      where a.volunteer_profile_id=v.id and a.event_edition_id=target_event and a.organizational_unit_id=any(b.unit_ids)
        and a.status='active' and a.starts_on<=(now() at time zone 'Asia/Colombo')::date
        and (a.ends_on is null or a.ends_on>=(now() at time zone 'Asia/Colombo')::date)
    )
  )
) volunteers
cross join lateral (
  select count(*)::integer as total,
    count(*) filter (where t.status='completed')::integer as completed,
    count(*) filter (where t.status<>'completed' and t.due_on<(now() at time zone 'Asia/Colombo')::date)::integer as overdue,
    count(*) filter (where t.status='blocked')::integer as blocked
  from public.tasks t where t.event_edition_id=target_event and t.organizational_unit_id=any(b.unit_ids) and t.status not in ('draft','cancelled')
) tasks
cross join lateral (
  select count(*)::integer as total,
    count(*) filter (where m.completed_at is not null)::integer as completed,
    count(*) filter (where m.completed_at is null and m.due_on<(now() at time zone 'Asia/Colombo')::date)::integer as overdue
  from public.milestones m where m.event_edition_id=target_event and m.organizational_unit_id=any(b.unit_ids)
) milestones
cross join lateral (
  select count(*)::integer as total from public.coordination_requests q
  where q.event_edition_id=target_event and q.status not in ('draft','completed','rejected','cancelled')
    and (q.requesting_unit_id=any(b.unit_ids) or q.receiving_unit_id=any(b.unit_ids))
) requests
left join lateral (
  select w.period_end,w.status from public.weekly_reports w
  where w.event_edition_id=target_event and w.organizational_unit_id=any(b.unit_ids) and w.status in ('submitted','reviewed')
  order by w.period_end desc,w.submitted_at desc nulls last,w.id limit 1
) report on true
where b.my_committee or exists(select 1 from comparison_access)
order by b.root_name;
$$;

revoke all on function app_private.get_committee_delivery_summary(uuid) from public,anon;
grant execute on function app_private.get_committee_delivery_summary(uuid) to authenticated;

create function public.get_committee_delivery_summary(target_event uuid)
returns table (
  committee_unit_id uuid, committee_name text, my_committee boolean,
  active_member_count integer, active_volunteer_count integer,
  task_count integer, completed_task_count integer, overdue_task_count integer, blocked_task_count integer,
  milestone_count integer, completed_milestone_count integer, overdue_milestone_count integer,
  open_request_count integer, latest_report_on date, latest_report_status text
)
language sql stable security invoker set search_path = '' as $$
  select * from app_private.get_committee_delivery_summary(target_event);
$$;

revoke all on function public.get_committee_delivery_summary(uuid) from public,anon;
grant execute on function public.get_committee_delivery_summary(uuid) to authenticated;

-- Read permissions for heads apply across reports in their event even when
-- their role is assigned in a committee rather than the executive unit.
create function app_private.can_read_all_weekly_reports(target_event uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.organizational_units u on u.id=m.organizational_unit_id and u.is_active
    join public.role_assignments a on a.membership_id=m.id
    join public.roles r on r.id=a.role_id and r.event_edition_id=m.event_edition_id
    where m.event_edition_id=target_event and m.user_id=(select auth.uid())
      and m.is_active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())
      and r.permissions ? 'reports.read_all'
      and u.unit_type in ('committee','executive')
  );
$$;
revoke all on function app_private.can_read_all_weekly_reports(uuid) from public,anon;
grant execute on function app_private.can_read_all_weekly_reports(uuid) to authenticated;
-- Hosted projects may already have the later weekly-report policy installed.
do $$
begin
  if exists (select 1 from pg_policies where schemaname='public' and tablename='weekly_reports'
      and policyname='committee branch members and report executives read weekly reports') then
    alter policy "committee branch members and report executives read weekly reports" on public.weekly_reports using (
      app_private.can_read_all_weekly_reports(event_edition_id)
      or app_private.is_weekly_report_branch_member(event_edition_id,organizational_unit_id)
    );
  end if;
end;
$$;

notify pgrst,'reload schema';
commit;
