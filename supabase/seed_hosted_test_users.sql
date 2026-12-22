-- TEMPORARY hosted test accounts. Run manually in the Supabase SQL Editor
-- only when you want these known test credentials in the hosted project.
-- Delete these accounts and their test records after verification.
begin;

do $$
begin
  if exists (
    select 1 from auth.users
    where email in ('chair@exmo.test','head@exmo.test','member@exmo.test')
      and id not in (
        '91000000-0000-4000-8000-000000000001',
        '91000000-0000-4000-8000-000000000002',
        '91000000-0000-4000-8000-000000000003'
      )
  ) then
    raise exception 'A test email already belongs to a different Auth user id';
  end if;

  if not exists (select 1 from public.event_editions where name='EXMO' and year=2027)
     or not exists (select 1 from public.organizational_units where name='Executive Committee')
     or not exists (select 1 from public.organizational_units where name='Marketing Committee')
     or (select count(*) from public.roles where name in ('Chairperson','Committee Head','Committee Member')) < 3 then
    raise exception 'Run the EXMO migrations and base seed before adding hosted test accounts';
  end if;
end;
$$;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_token, recovery_token, email_change_token_new,
  email_change, email_change_token_current, phone_change, phone_change_token,
  reauthentication_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
  ('91000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000000','authenticated','authenticated','chair@exmo.test',extensions.crypt('ExmoLocalAdmin!2027',extensions.gen_salt('bf')),now(),'','','','','','','','','{"provider":"email","providers":["email"]}','{"full_name":"Hosted Test Chair"}',now(),now()),
  ('91000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000000','authenticated','authenticated','head@exmo.test',extensions.crypt('ExmoLocalHead!2027',extensions.gen_salt('bf')),now(),'','','','','','','','','{"provider":"email","providers":["email"]}','{"full_name":"Hosted Test Committee Head"}',now(),now()),
  ('91000000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@exmo.test',extensions.crypt('ExmoLocalMember!2027',extensions.gen_salt('bf')),now(),'','','','','','','','','{"provider":"email","providers":["email"]}','{"full_name":"Hosted Test Member"}',now(),now())
on conflict (id) do update set
  email = excluded.email,
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = excluded.email_confirmed_at,
  confirmation_token = '',
  recovery_token = '',
  email_change_token_new = '',
  email_change = '',
  email_change_token_current = '',
  phone_change = '',
  phone_change_token = '',
  reauthentication_token = '',
  raw_app_meta_data = excluded.raw_app_meta_data,
  raw_user_meta_data = excluded.raw_user_meta_data,
  updated_at = now();

insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at)
select u.id, u.id, u.id::text, jsonb_build_object('sub',u.id::text,'email',u.email), 'email', now(), now()
from auth.users u
where u.id in (
  '91000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000003'
)
on conflict (provider_id, provider) do update set
  user_id = excluded.user_id,
  identity_data = excluded.identity_data,
  updated_at = now();

insert into public.profiles (id, full_name, contact_email)
values
  ('91000000-0000-4000-8000-000000000001','Hosted Test Chair','chair@exmo.test'),
  ('91000000-0000-4000-8000-000000000002','Hosted Test Committee Head','head@exmo.test'),
  ('91000000-0000-4000-8000-000000000003','Hosted Test Member','member@exmo.test')
on conflict (id) do update set
  full_name = excluded.full_name,
  contact_email = excluded.contact_email;

with edition as (
  select id from public.event_editions where name='EXMO' and year=2027
), targets(user_id, unit_name, role_name) as (
  values
    ('91000000-0000-4000-8000-000000000001'::uuid,'Executive Committee','Chairperson'),
    ('91000000-0000-4000-8000-000000000002'::uuid,'Marketing Committee','Committee Head'),
    ('91000000-0000-4000-8000-000000000003'::uuid,'Marketing Committee','Committee Member')
), created_memberships as (
  insert into public.memberships (event_edition_id, organizational_unit_id, user_id, is_active)
  select edition.id, unit.id, targets.user_id, true
  from targets
  cross join edition
  join public.organizational_units unit on unit.event_edition_id=edition.id and unit.name=targets.unit_name
  on conflict (event_edition_id, organizational_unit_id, user_id)
  do update set is_active=true
  returning id, user_id, event_edition_id
)
insert into public.role_assignments (membership_id, role_id)
select membership.id, role.id
from created_memberships membership
join targets on targets.user_id=membership.user_id
join public.roles role on role.event_edition_id=membership.event_edition_id and role.name=targets.role_name
on conflict do nothing;

commit;
