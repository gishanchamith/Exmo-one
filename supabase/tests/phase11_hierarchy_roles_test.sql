begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(10);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','committee-head-phase11@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 11 Committee Head"}'),
  ('22222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','subcommittee-member-phase11@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 11 Subcommittee Member"}'),
  ('33333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','ecr-phase11@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 11 ECR"}');

do $$
declare
  event_id uuid;
  executive_unit uuid;
  committee_unit uuid;
  subcommittee_unit uuid;
  head_membership uuid;
  target_membership uuid;
  ecr_membership uuid;
begin
  select id into strict event_id from public.event_editions where name='EXMO' and year=2027;
  select id into strict executive_unit from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into strict committee_unit from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  select id into strict subcommittee_unit from public.organizational_units where event_edition_id=event_id and parent_id=committee_unit and name='Design';

  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
  values(event_id,committee_unit,'11111111-1111-4111-8111-111111111111') returning id into head_membership;
  insert into public.role_assignments(membership_id,role_id)
  select head_membership,id from public.roles where event_edition_id=event_id and name='Committee Head';

  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
  values(event_id,subcommittee_unit,'22222222-2222-4222-8222-222222222222') returning id into target_membership;
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
  values(event_id,committee_unit,'33333333-3333-4333-8333-333333333333') returning id into ecr_membership;
  insert into public.role_assignments(membership_id,role_id)
  select ecr_membership,id from public.roles where event_edition_id=event_id and name='Executive Committee Representative (ECR)';
end $$;

select is((select count(*)::int from public.roles where name='Executive Committee Representative (ECR)'),1,'the ECR role is provisioned');
select ok((select permissions ? 'departments.read' from public.roles where name='Executive Committee Representative (ECR)'), 'ECR can open aggregate committee progress');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select ok(app_private.role_matches_unit(
  (select id from public.organizational_units where name='Marketing Committee'),
  (select id from public.roles where name='Executive Committee Representative (ECR)')
), 'ECR role matches a main committee unit');
select ok(not app_private.role_matches_unit(
  (select id from public.organizational_units where name='Executive Committee'),
  (select id from public.roles where name='Executive Committee Representative (ECR)')
), 'ECR role cannot be assigned to the executive unit');
select ok(app_private.role_matches_unit(
  (select id from public.organizational_units where name='Executive Committee'),
  (select id from public.roles where name='Chairperson')
), 'Chairperson role matches the executive unit');

select ok(app_private.has_unit_permission(
  (select id from public.organizational_units where name='Design'), 'members.manage'
), 'committee head permission flows down to the subcommittee');
select ok(app_private.can_assign_role(
  (select id from public.memberships where user_id='22222222-2222-4222-8222-222222222222'),
  (select id from public.roles where name='Subcommittee Lead')
), 'committee head can appoint a subcommittee lead');
insert into public.role_assignments(membership_id,role_id,assigned_by)
select member.id, role.id, (select auth.uid())
from public.memberships member
join public.roles role on role.event_edition_id=member.event_edition_id and role.name='Subcommittee Lead'
where member.user_id='22222222-2222-4222-8222-222222222222';
select is((select count(*)::int from public.role_assignments assignment join public.roles role on role.id=assignment.role_id where role.name='Subcommittee Lead'),1,'valid descendant role assignment succeeds');
select throws_ok(
  $$insert into public.role_assignments(membership_id,role_id,assigned_by)
    select member.id, role.id, (select auth.uid())
    from public.memberships member
    join public.roles role on role.event_edition_id=member.event_edition_id and role.name='Chairperson'
    where member.user_id='22222222-2222-4222-8222-222222222222'$$,
  '42501', null, 'committee head cannot assign an executive role to a subcommittee member'
);

select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select is(
  (select count(*)::int from public.get_committee_progress_summary()),
  (select count(*)::int from public.organizational_units where event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027) and unit_type='committee'),
  'ECR receives aggregate progress for each main committee'
);

select * from finish();
rollback;
