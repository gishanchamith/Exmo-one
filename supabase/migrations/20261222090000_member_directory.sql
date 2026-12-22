-- Scoped member directory: expose only names, unit, role and membership dates.
-- Email, phone and profile metadata stay behind the profiles table RLS policy.
create or replace function app_private.get_member_directory(search_text text default null)
returns table (
  event_edition_id uuid,
  organizational_unit_id uuid,
  unit_name text,
  user_id uuid,
  full_name text,
  membership_title text,
  is_active boolean,
  starts_at timestamptz,
  ends_at timestamptz,
  role_names text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    member.event_edition_id,
    member.organizational_unit_id,
    unit.name,
    member.user_id,
    profile.full_name,
    member.title,
    member.is_active and (member.ends_at is null or member.ends_at > now()),
    member.starts_at,
    member.ends_at,
    coalesce(roles.names, array[]::text[])
  from public.memberships member
  join public.profiles profile on profile.id = member.user_id
  join public.organizational_units unit
    on unit.id = member.organizational_unit_id
    and unit.event_edition_id = member.event_edition_id
  left join lateral (
    select array_agg(role.name order by role.name) as names
    from public.role_assignments assignment
    join public.roles role
      on role.id = assignment.role_id
      and role.event_edition_id = member.event_edition_id
    where assignment.membership_id = member.id
  ) roles on true
  where (select auth.uid()) is not null
    and (
      app_private.is_unit_member(member.organizational_unit_id)
      or app_private.has_unit_permission(member.organizational_unit_id, 'members.read')
      or app_private.has_unit_permission(member.organizational_unit_id, 'members.manage')
      or app_private.has_event_permission(member.event_edition_id, 'members.read')
      or app_private.has_event_permission(member.event_edition_id, 'members.manage')
    )
    and (
      nullif(btrim(coalesce(search_text, '')), '') is null
      or profile.full_name ilike '%' || left(btrim(search_text), 100) || '%'
      or unit.name ilike '%' || left(btrim(search_text), 100) || '%'
      or coalesce(member.title, '') ilike '%' || left(btrim(search_text), 100) || '%'
      or exists (
        select 1
        from public.role_assignments assignment
        join public.roles role on role.id = assignment.role_id
        where assignment.membership_id = member.id
          and role.name ilike '%' || left(btrim(search_text), 100) || '%'
          and role.event_edition_id = member.event_edition_id
      )
    )
  order by unit.name, profile.full_name, member.starts_at desc;
$$;

revoke all on function app_private.get_member_directory(text) from public, anon;
grant execute on function app_private.get_member_directory(text) to authenticated;

create or replace function public.get_member_directory(search_text text default null)
returns table (
  event_edition_id uuid,
  organizational_unit_id uuid,
  unit_name text,
  user_id uuid,
  full_name text,
  membership_title text,
  is_active boolean,
  starts_at timestamptz,
  ends_at timestamptz,
  role_names text[]
)
language sql
security invoker
set search_path = ''
as $$
  select * from app_private.get_member_directory(search_text);
$$;
revoke all on function public.get_member_directory(text) from public, anon;
grant execute on function public.get_member_directory(text) to authenticated;

-- Resolve a confirmed EXMO login by email and add its membership without
-- exposing auth.users or profile contact details through the Data API.
create or replace function app_private.add_member_by_email(
  target_unit uuid,
  target_email text,
  target_title text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  target_event uuid;
  target_user uuid;
  inserted_membership uuid;
  normalized_email text := lower(btrim(coalesce(target_email, '')));
  normalized_title text := nullif(btrim(coalesce(target_title, '')), '');
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Sign in is required.';
  end if;
  if char_length(normalized_email) < 3 or char_length(normalized_email) > 320
     or position('@' in normalized_email) < 2 then
    raise exception using errcode = '22023', message = 'Enter a valid account email.';
  end if;
  if normalized_title is not null and char_length(normalized_title) > 120 then
    raise exception using errcode = '22023', message = 'Position title is too long.';
  end if;

  select unit.event_edition_id into target_event
  from public.organizational_units unit
  where unit.id = target_unit and unit.is_active;
  if target_event is null then
    raise exception using errcode = 'P0002', message = 'The organizational unit is unavailable.';
  end if;
  if not app_private.has_unit_permission(target_unit, 'members.manage')
     and not app_private.has_event_permission(target_event, 'members.manage') then
    raise exception using errcode = '42501', message = 'You cannot manage membership for this unit.';
  end if;

  select profile.id into target_user
  from auth.users auth_user
  join public.profiles profile on profile.id = auth_user.id
  where lower(auth_user.email) = normalized_email
    and auth_user.email_confirmed_at is not null
    and profile.status = 'active'
  limit 1;
  if target_user is null then
    raise exception using errcode = 'P0002', message = 'No confirmed active EXMO account uses that email.';
  end if;

  insert into public.memberships(event_edition_id, organizational_unit_id, user_id, title)
  values (target_event, target_unit, target_user, normalized_title)
  returning id into inserted_membership;
  return inserted_membership;
exception
  when unique_violation then
    raise exception using errcode = '23505', message = 'This account already has a membership in that unit.';
end;
$$;
revoke all on function app_private.add_member_by_email(uuid, text, text) from public, anon;
grant execute on function app_private.add_member_by_email(uuid, text, text) to authenticated;

-- Public RPC wrapper is SECURITY INVOKER. Privileged work stays in the
-- unexposed app_private schema and checks the caller's permission itself.
create or replace function public.add_member_by_email(
  target_unit uuid,
  target_email text,
  target_title text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select app_private.add_member_by_email(target_unit, target_email, target_title);
$$;
revoke all on function public.add_member_by_email(uuid, text, text) from public, anon;
grant execute on function public.add_member_by_email(uuid, text, text) to authenticated;

-- Count current volunteers for every main committee, including volunteers
-- assigned to that committee from a different home unit. Return counts only.
create or replace function app_private.get_committee_volunteer_summary()
returns table (
  event_edition_id uuid,
  committee_unit_id uuid,
  active_volunteer_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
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
      (role.name = 'Committee Head' and member_unit.unit_type = 'committee')
      or (role.name in ('Chairperson', 'Vice Chairperson', 'Executive Officer') and member_unit.unit_type = 'executive')
    )
), committee_tree as (
  select committee.event_edition_id,
    committee.id as committee_unit_id,
    committee.id as organizational_unit_id,
    array[committee.id]::uuid[] as path
  from public.organizational_units committee
  join authorized_events event on event.event_edition_id = committee.event_edition_id
  join public.event_editions edition on edition.id = committee.event_edition_id
  where committee.unit_type = 'committee'
    and committee.is_active
    and not edition.is_archived

  union all

  select tree.event_edition_id,
    tree.committee_unit_id,
    child.id as organizational_unit_id,
    tree.path || child.id
  from committee_tree tree
  join public.organizational_units child
    on child.parent_id = tree.organizational_unit_id
    and child.event_edition_id = tree.event_edition_id
  where child.is_active and not child.id = any(tree.path)
), committees as (
  select distinct event_edition_id, committee_unit_id from committee_tree
)
select committee.event_edition_id,
  committee.committee_unit_id,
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

create or replace function public.get_committee_volunteer_summary()
returns table (
  event_edition_id uuid,
  committee_unit_id uuid,
  active_volunteer_count integer
)
language sql
security invoker
set search_path = ''
as $$
  select * from app_private.get_committee_volunteer_summary();
$$;
revoke all on function public.get_committee_volunteer_summary() from public, anon;
grant execute on function public.get_committee_volunteer_summary() to authenticated;

notify pgrst, 'reload schema';
