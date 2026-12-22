begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('14111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase14-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 14 Committee Head"}'),
  ('14222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase14-unassigned@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 14 Unassigned"}');

do $$
declare
  event_id uuid;
  marketing_id uuid;
  marketing_head uuid;
begin
  select id into strict event_id from public.event_editions where name = 'EXMO' and year = 2027;
  select id into strict marketing_id from public.organizational_units where event_edition_id = event_id and name = 'Marketing Committee';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '14111111-1111-4111-8111-111111111111') returning id into marketing_head;
  insert into public.role_assignments(membership_id, role_id)
  select marketing_head, role.id from public.roles role
  where role.event_edition_id = event_id and role.name = 'Committee Head';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','14111111-1111-4111-8111-111111111111',true);
select ok(public.can_manage_member_unit((select id from public.organizational_units where name = 'Marketing Committee')), 'committee head can create accounts in their own committee');
select ok(public.can_manage_member_unit((select id from public.organizational_units where name = 'Design')), 'committee head can create accounts in a descendant subcommittee');
select ok(not public.can_manage_member_unit((select id from public.organizational_units where name = 'Finance Committee')), 'committee head cannot create accounts in a sibling committee');
select ok(not public.can_manage_member_unit((select id from public.organizational_units where name = 'Executive Committee')), 'committee head cannot create accounts above their hierarchy');
select set_config('request.jwt.claim.sub','14222222-2222-4222-8222-222222222222',true);
select ok(not public.can_manage_member_unit((select id from public.organizational_units where name = 'Marketing Committee')), 'a member without a managing role cannot create accounts');

select * from finish();
rollback;
