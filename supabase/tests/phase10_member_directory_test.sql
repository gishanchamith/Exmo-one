begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(17);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('41111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','chair-directory@example.test','',now(),now(),now(),'{}','{"full_name":"Directory Chair"}'),
  ('42222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member-one-directory@example.test','',now(),now(),now(),'{}','{"full_name":"Marketing Member One"}'),
  ('43333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member-two-directory@example.test','',now(),now(),now(),'{}','{"full_name":"Marketing Member Two"}'),
  ('44444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','other-directory@example.test','',now(),now(),now(),'{}','{"full_name":"Finance Member"}'),
  ('45555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','new-member@example.test','',now(),now(),now(),'{}','{"full_name":"New Account Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; finance_id uuid; inserted_membership uuid; cross_assigned_volunteer uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  select id into finance_id from public.organizational_units where event_edition_id=event_id and name='Finance Committee';

  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'41111111-1111-4111-8111-111111111111') returning id into inserted_membership;
  insert into public.role_assignments(membership_id,role_id)
    select inserted_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id,title)
  values
    (event_id,marketing_id,'42222222-2222-4222-8222-222222222222','Designer'),
    (event_id,marketing_id,'43333333-3333-4333-8333-333333333333','Editor'),
    (event_id,finance_id,'44444444-4444-4444-8444-444444444444','Treasurer');
  insert into public.role_assignments(membership_id,role_id)
    select member.id, role.id
    from public.memberships member
    join public.roles role on role.event_edition_id=member.event_edition_id and role.name='Chairperson'
    where member.user_id='44444444-4444-4444-8444-444444444444' and member.organizational_unit_id=finance_id;
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email)
  values(event_id,finance_id,'Cross Committee Volunteer','cross-committee@example.test')
  returning id into cross_assigned_volunteer;
  insert into public.volunteer_unit_assignments(event_edition_id,volunteer_profile_id,organizational_unit_id,assignment_title,status)
  values(event_id,cross_assigned_volunteer,marketing_id,'Outreach volunteer','active');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','41111111-1111-4111-8111-111111111111',true);
select is((select count(*)::int from public.get_member_directory(null) where user_id in ('41111111-1111-4111-8111-111111111111','42222222-2222-4222-8222-222222222222','43333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444')),4,'executive member can see the event member directory');
select lives_ok($$select public.add_member_by_email((select id from public.organizational_units where name='Finance Committee'),'new-member@example.test','Budget Assistant')$$,'authorized executive can add a confirmed account by email');
select is((select membership_title from public.get_member_directory('New Account Member')),'Budget Assistant','new membership is visible with its position title');
select is((select active_volunteer_count from public.get_committee_volunteer_summary() where committee_unit_id=(select id from public.organizational_units where name='Marketing Committee')),1,'committee progress counts a volunteer assigned from another home unit');
select is((select active_volunteer_count from public.get_committee_volunteer_summary() where committee_unit_id=(select id from public.organizational_units where name='Finance Committee')),1,'committee progress also retains the volunteer home unit count');

select set_config('request.jwt.claim.sub','42222222-2222-4222-8222-222222222222',true);
select is((select count(*)::int from public.get_member_directory(null) where user_id in ('41111111-1111-4111-8111-111111111111','42222222-2222-4222-8222-222222222222','43333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444','45555555-5555-4555-8555-555555555555')),2,'committee member sees memberships in their own unit only');
select is((select count(*)::int from public.get_member_directory('Marketing Member Two')),1,'member directory search filters the authorized unit');
select is((select count(*)::int from public.get_member_directory(null) where unit_name='Finance Committee'),0,'committee member cannot see another committee directory');
select throws_ok($$select public.add_member_by_email((select id from public.organizational_units where name='Finance Committee'),'new-member@example.test',null)$$,'42501',null,'ordinary committee member cannot add accounts to another unit');

select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select is((select count(*)::int from public.get_committee_progress_summary()),0,'executive-only role assigned to a committee unit cannot see shared progress');
select is((select count(*)::int from public.get_committee_volunteer_summary()),0,'executive-only role assigned to a committee unit cannot see volunteer totals');

select ok(position('contact_email' in pg_get_function_result('public.get_member_directory(text)'::regprocedure))=0,'directory function does not return private contact email');
select ok(not has_function_privilege('anon','public.get_member_directory(text)','execute'),'anonymous users cannot execute member directory function');
select ok(not has_function_privilege('anon','public.add_member_by_email(uuid,text,text)','execute'),'anonymous users cannot add memberships by email');
select ok(not (select prosecdef from pg_proc where oid='public.get_member_directory(text)'::regprocedure),'directory RPC runs with invoker privileges');
select ok(not (select prosecdef from pg_proc where oid='public.get_committee_volunteer_summary()'::regprocedure),'volunteer summary RPC runs with invoker privileges');
select ok(not (select prosecdef from pg_proc where oid='public.add_member_by_email(uuid,text,text)'::regprocedure),'membership RPC runs with invoker privileges');

select * from finish();
rollback;
