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

  -- The first Auth user may have been created before the profile trigger.
  insert into public.profiles(id,full_name,contact_email)
  select u.id,coalesce(nullif(u.raw_user_meta_data->>'full_name',''),split_part(coalesce(u.email,'Chairperson'),'@',1)),u.email
  from auth.users u where u.id=bootstrap_user and u.email_confirmed_at is not null
  on conflict (id) do nothing;
  if not exists(select 1 from auth.users where id=bootstrap_user and email_confirmed_at is not null) then
    raise exception 'The bootstrap Auth account must exist and have a confirmed email';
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
