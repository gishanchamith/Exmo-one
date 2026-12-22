begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(8);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('66666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase6-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 6 Committee Head"}'),
  ('77777777-7777-4777-8777-777777777777','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase6-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 6 Committee Member"}');

do $$
declare event_id uuid; marketing_id uuid; head_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'66666666-6666-4666-8666-666666666666') returning id into head_membership;
  insert into public.role_assignments(membership_id,role_id)
    select head_membership,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'77777777-7777-4777-8777-777777777777') returning id into member_membership;
  insert into public.role_assignments(membership_id,role_id)
    select member_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email)
    select event_id,marketing_id,'Marketing Pool Test','phase6-marketing@example.test';
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email)
    select event_id,unit.id,'Finance Pool Test','phase6-finance@example.test'
    from public.organizational_units unit where unit.event_edition_id=event_id and unit.name='Finance Committee';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select is((select count(*)::int from public.get_committee_progress_summary()),4,'a committee head sees only the four safe committee scorecards');
select ok((select bool_and(active_member_count >= 1) from public.get_committee_progress_summary() where committee_name='Marketing Committee'),'scorecard includes a team-level membership count');
select is((select active_volunteer_count from public.get_committee_progress_summary() where committee_name='Marketing Committee'),1,'scorecard includes only an aggregate volunteer count');
select ok(
  position('email' in pg_get_function_result('public.get_committee_progress_summary()'::regprocedure))=0
  and position('phone' in pg_get_function_result('public.get_committee_progress_summary()'::regprocedure))=0
  and position('emergency_contact' in pg_get_function_result('public.get_committee_progress_summary()'::regprocedure))=0
  and position('summary' in pg_get_function_result('public.get_committee_progress_summary()'::regprocedure))=0
  and position('title' in pg_get_function_result('public.get_committee_progress_summary()'::regprocedure))=0,
  'scorecard exposes no contact details, task titles, or report narratives'
);
select ok(not (select prosecdef from pg_proc where oid='public.get_committee_progress_summary()'::regprocedure),'public summary RPC runs with invoker privileges');
select ok(not app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027),'eventprep.manage'),'committee head cannot turn unit permission into event-wide access');
select is((select count(*)::int from public.volunteer_profiles),1,'committee head can read own committee volunteer records, not other committees');

select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select is((select count(*)::int from public.get_committee_progress_summary()),0,'ordinary committee members cannot access cross-committee scorecards');

select * from finish();
rollback;
