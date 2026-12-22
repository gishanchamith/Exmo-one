begin;

-- Global report readers are limited to executive leaders and main committee
-- heads. Committee members otherwise read reports within their committee tree.
update public.roles
set permissions = (coalesce(permissions, '[]'::jsonb) - 'reports.read_all' - 'reports.review_all')
  || case when name in (
    'Chairperson', 'Vice Chairperson', 'Executive Officer',
    'Committee Head', 'Assistant Committee Head',
    'Programme Head', 'Programme Assistant Head',
    'Logistics Head', 'Logistics Assistant Head'
  ) then '["reports.read_all"]'::jsonb else '[]'::jsonb end
  || case when name in ('Chairperson', 'Vice Chairperson', 'Executive Officer')
    then '["reports.review_all"]'::jsonb else '[]'::jsonb end;

create or replace function app_private.is_weekly_report_branch_member(target_event uuid, target_unit uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with recursive unit_path as (
    select unit.id, unit.parent_id, unit.unit_type, 0 as distance
    from public.organizational_units unit
    where unit.id = target_unit and unit.event_edition_id = target_event
    union all
    select parent.id, parent.parent_id, parent.unit_type, path.distance + 1
    from public.organizational_units parent
    join unit_path path on parent.id = path.parent_id
    where parent.event_edition_id = target_event and path.distance < 16
  ), branch_root as (
    select path.id, path.unit_type
    from unit_path path
    where path.unit_type in ('committee', 'faculty', 'departmental_oc')
    order by path.distance desc
    limit 1
  ), reporting_root as (
    select branch_root.id, branch_root.unit_type from branch_root
    union all
    select target_unit, (select unit.unit_type from public.organizational_units unit
      where unit.id = target_unit and unit.event_edition_id = target_event)
    where not exists (select 1 from branch_root)
  ), branch_units as (
    select unit.id, root.unit_type as root_type
    from public.organizational_units unit
    join reporting_root root on root.id = unit.id
    where unit.event_edition_id = target_event
    union all
    select child.id, parent.root_type
    from public.organizational_units child
    join branch_units parent on child.parent_id = parent.id
    where child.event_edition_id = target_event and parent.root_type <> 'executive'
  )
  select exists (
    select 1
    from public.memberships member
    join branch_units branch on branch.id = member.organizational_unit_id
    where member.event_edition_id = target_event
      and member.user_id = (select auth.uid())
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
  );
$$;
revoke all on function app_private.is_weekly_report_branch_member(uuid, uuid) from public, anon;
grant execute on function app_private.is_weekly_report_branch_member(uuid, uuid) to authenticated;

drop policy if exists "unit members read weekly reports" on public.weekly_reports;
drop policy if exists "committee branch members and report executives read weekly reports" on public.weekly_reports;
create policy "committee branch members and report executives read weekly reports"
  on public.weekly_reports for select to authenticated using (
    app_private.has_event_permission(event_edition_id, 'reports.read_all')
    or app_private.is_weekly_report_branch_member(event_edition_id, organizational_unit_id)
  );

-- Reading a report across committees does not grant permission to edit or review it.
drop policy if exists "report authors edit drafts and executives review" on public.weekly_reports;
drop policy if exists "authors and scoped reviewers update weekly reports" on public.weekly_reports;
create policy "authors and scoped reviewers update weekly reports"
  on public.weekly_reports for update to authenticated
  using (
    (status = 'draft' and exists (
      select 1 from public.memberships author
      where author.id = submitted_by_membership_id and author.user_id = (select auth.uid())
    ))
    or app_private.has_unit_permission(organizational_unit_id, 'reports.review')
    or app_private.has_event_permission(event_edition_id, 'reports.review_all')
  )
  with check (
    (status in ('draft', 'submitted') and exists (
      select 1 from public.memberships author
      where author.id = submitted_by_membership_id and author.user_id = (select auth.uid())
    ))
    or app_private.has_unit_permission(organizational_unit_id, 'reports.review')
    or app_private.has_event_permission(event_edition_id, 'reports.review_all')
  );

notify pgrst, 'reload schema';
commit;
