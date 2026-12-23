begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('13111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase13-committee-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 13 Committee Head"}'),
  ('13222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase13-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 13 Member"}'),
  ('13333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase13-other@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 13 Other Account"}');

do $$
declare
  event_id uuid;
  marketing_id uuid;
  finance_id uuid;
  manager_membership uuid;
  target_membership uuid;
begin
  select id into strict event_id from public.event_editions where name = 'EXMO' and year = 2027;
  select id into strict marketing_id from public.organizational_units where event_edition_id = event_id and name = 'Marketing Committee';
  select id into strict finance_id from public.organizational_units where event_edition_id = event_id and name = 'Finance Committee';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '13111111-1111-4111-8111-111111111111') returning id into manager_membership;
  insert into public.role_assignments(membership_id, role_id)
  select manager_membership, role.id from public.roles role
  where role.event_edition_id = event_id and role.name = 'Committee Head';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '13222222-2222-4222-8222-222222222222') returning id into target_membership;
  insert into public.role_assignments(membership_id, role_id)
  select target_membership, role.id from public.roles role
  where role.event_edition_id = event_id and role.name in ('Committee Head', 'Committee Member');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','13111111-1111-4111-8111-111111111111',true);
select lives_ok(
  $$update public.memberships set title = 'Updated committee position' where user_id = '13222222-2222-4222-8222-222222222222'$$,
  'unit manager can update membership details'
);
select lives_ok(
  $$delete from public.role_assignments where membership_id = (select id from public.memberships where user_id = '13222222-2222-4222-8222-222222222222') and role_id = (select id from public.roles where name = 'Committee Member' and event_edition_id = (select id from public.event_editions where name = 'EXMO' and year = 2027))$$,
  'unit manager can remove a role in their assignment scope'
);
delete from public.role_assignments
where membership_id = (select id from public.memberships where user_id = '13222222-2222-4222-8222-222222222222')
  and role_id = (select id from public.roles where name = 'Committee Head' and event_edition_id = (select id from public.event_editions where name = 'EXMO' and year = 2027));
select is((select count(*)::int from public.role_assignments assignment join public.roles role on role.id = assignment.role_id where role.name = 'Committee Head' and assignment.membership_id = (select id from public.memberships where user_id = '13222222-2222-4222-8222-222222222222')),1,'committee head cannot remove a protected committee leadership role');
select throws_ok(
  $$update public.memberships set user_id = '13333333-3333-4333-8333-333333333333' where user_id = '13222222-2222-4222-8222-222222222222'$$,
  '42501', null, 'membership is not moved across units'
);
select ok(not has_table_privilege('authenticated','public.memberships','delete'),'membership history cannot be deleted through the authenticated API');

select * from finish();
rollback;
