begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(9);

insert into auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values
  ('17111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-program-member@example.test','',now(),now(),now(),'{}','{"full_name":"Programme Subcommittee Member"}'),
  ('17222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-publicity-member@example.test','',now(),now(),now(),'{}','{"full_name":"Publicity Subcommittee Member"}'),
  ('17333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-committee-head@example.test','',now(),now(),now(),'{}','{"full_name":"Finance Committee Head"}'),
  ('17444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-assistant-head@example.test','',now(),now(),now(),'{}','{"full_name":"Marketing Assistant Committee Head"}'),
  ('17555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-chair@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 17 Chairperson"}'),
  ('17666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-programme-reporter@example.test','',now(),now(),now(),'{}','{"full_name":"Programme Head Reporter"}'),
  ('17777777-7777-4777-8777-777777777777','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase17-programme-subcommittee@example.test','',now(),now(),now(),'{}','{"full_name":"Programme Logistics Subcommittee Member"}');

do $$
declare
  event_id uuid;
  programme_id uuid;
  day_programme_id uuid;
  logistics_ops_id uuid;
  publicity_id uuid;
  finance_id uuid;
  marketing_id uuid;
  executive_id uuid;
  programme_member uuid;
  second_programme_member uuid;
  publicity_member uuid;
  finance_head uuid;
  marketing_assistant uuid;
  chair_membership uuid;
  reporter_membership uuid;
begin
  select id into strict event_id from public.event_editions where name='EXMO' and year=2027;
  select id into strict programme_id from public.organizational_units where event_edition_id=event_id and name='Programme & Logistics Committee';
  select id into strict day_programme_id from public.organizational_units where event_edition_id=event_id and parent_id=programme_id and name='Day Programme';
  select id into strict logistics_ops_id from public.organizational_units where event_edition_id=event_id and parent_id=programme_id and name='Logistics & Operations';
  select id into strict publicity_id from public.organizational_units where event_edition_id=event_id and name='Publicity';
  select id into strict finance_id from public.organizational_units where event_edition_id=event_id and name='Finance Committee';
  select id into strict marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  select id into strict executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';

  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,day_programme_id,'17111111-1111-4111-8111-111111111111') returning id into programme_member;
  insert into public.role_assignments(membership_id,role_id)
    select programme_member,id from public.roles where event_edition_id=event_id and name='Subcommittee Member';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,logistics_ops_id,'17777777-7777-4777-8777-777777777777') returning id into second_programme_member;
  insert into public.role_assignments(membership_id,role_id)
    select second_programme_member,id from public.roles where event_edition_id=event_id and name='Subcommittee Member';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,publicity_id,'17222222-2222-4222-8222-222222222222') returning id into publicity_member;
  insert into public.role_assignments(membership_id,role_id)
    select publicity_member,id from public.roles where event_edition_id=event_id and name='Subcommittee Member';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,finance_id,'17333333-3333-4333-8333-333333333333') returning id into finance_head;
  insert into public.role_assignments(membership_id,role_id)
    select finance_head,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'17444444-4444-4444-8444-444444444444') returning id into marketing_assistant;
  insert into public.role_assignments(membership_id,role_id)
    select marketing_assistant,id from public.roles where event_edition_id=event_id and name='Assistant Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'17555555-5555-4555-8555-555555555555') returning id into chair_membership;
  insert into public.role_assignments(membership_id,role_id)
    select chair_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,programme_id,'17666666-6666-4666-8666-666666666666') returning id into reporter_membership;
  insert into public.role_assignments(membership_id,role_id)
    select reporter_membership,id from public.roles where event_edition_id=event_id and name='Programme Head';

  insert into public.weekly_reports(id,event_edition_id,organizational_unit_id,period_start,period_end,summary,submitted_by_membership_id)
  values('17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',event_id,programme_id,current_date-7,current_date,
    'Programme committee weekly report',reporter_membership);
  insert into public.weekly_reports(id,event_edition_id,organizational_unit_id,period_start,period_end,summary,submitted_by_membership_id)
  values('17bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',event_id,executive_id,current_date-7,current_date,
    'Executive committee weekly report',chair_membership);
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','17777777-7777-4777-8777-777777777777',true);
select is((select count(*)::int from public.weekly_reports where id='17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'programme subcommittee member can read the parent committee report');

select set_config('request.jwt.claim.sub','17111111-1111-4111-8111-111111111111',true);
select is((select count(*)::int from public.weekly_reports where id='17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'members in any programme subcommittee can read the programme report');
select is((select count(*)::int from public.weekly_reports where id='17bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),0,'programme members cannot read an executive-only report through branch membership');

select set_config('request.jwt.claim.sub','17222222-2222-4222-8222-222222222222',true);
select is((select count(*)::int from public.weekly_reports where id='17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),0,'publicity committee member cannot read the programme report');

select set_config('request.jwt.claim.sub','17333333-3333-4333-8333-333333333333',true);
select is((select count(*)::int from public.weekly_reports where id in ('17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','17bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')),2,'committee head can view reports across committees');
update public.weekly_reports set review_note='outside committee review attempt' where id='17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((select review_note from public.weekly_reports where id='17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'','committee head view access does not permit reviewing another committee report');

select set_config('request.jwt.claim.sub','17444444-4444-4444-8444-444444444444',true);
select is((select count(*)::int from public.weekly_reports where id in ('17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','17bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')),2,'assistant committee head can view reports across committees');

select set_config('request.jwt.claim.sub','17555555-5555-4555-8555-555555555555',true);
select is((select count(*)::int from public.weekly_reports where id in ('17aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','17bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')),2,'executive committee can view all weekly reports');
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027),'reports.review_all'),'executive chair can review reports across committees');

select * from finish();
rollback;
