-- Run once in the Supabase SQL editor after migrations and seed.sql.
-- Replace the UUID below with the id of an existing Supabase Auth user.
do $$
declare
  bootstrap_user uuid := '00000000-0000-0000-0000-000000000000';
  event_id uuid;
  executive_unit_id uuid;
  chair_role_id uuid;
  membership_id uuid;
begin
  if bootstrap_user = '00000000-0000-0000-0000-000000000000' then
    raise exception 'Replace bootstrap_user with the UUID of an existing Auth user';
  end if;

  select id into strict event_id
  from public.event_editions where name = 'EXMO' and year = 2027;
  select id into strict executive_unit_id
  from public.organizational_units
  where event_edition_id = event_id and name = 'Executive Committee';
  select id into strict chair_role_id
  from public.roles where event_edition_id = event_id and name = 'Chairperson';

  insert into public.memberships (event_edition_id, organizational_unit_id, user_id, is_active)
  values (event_id, executive_unit_id, bootstrap_user, true)
  on conflict (event_edition_id, organizational_unit_id, user_id)
  do update set is_active = true
  returning id into membership_id;

  insert into public.role_assignments (membership_id, role_id)
  values (membership_id, chair_role_id)
  on conflict do nothing;
end;
$$;
