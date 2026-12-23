begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(5);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('88888888-8888-4888-8888-888888888888','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase7-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 7 Committee Head"}'),
  ('99999999-9999-4999-8999-999999999999','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase7-officer@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 7 Executive HR Lead"}'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase7-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 7 Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; finance_id uuid; marketing_head uuid; officer uuid; ordinary_member uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  select id into finance_id from public.organizational_units where event_edition_id=event_id and name='Finance Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'88888888-8888-4888-8888-888888888888') returning id into marketing_head;
  insert into public.role_assignments(membership_id,role_id)
    select marketing_head,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'99999999-9999-4999-8999-999999999999') returning id into officer;
  insert into public.role_assignments(membership_id,role_id)
    select officer,id from public.roles where event_edition_id=event_id and name='Vice Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') returning id into ordinary_member;
  insert into public.role_assignments(membership_id,role_id)
    select ordinary_member,id from public.roles where event_edition_id=event_id and name='Committee Member';
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email,skills,interests,availability_days,onboarding_status)
    values(event_id,marketing_id,'Marketing Pool Test','phase7-marketing@example.test',array['design','writing'],array['communications'],array['monday','saturday'],'in_progress');
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email)
    values(event_id,finance_id,'Finance Pool Test','phase7-finance@example.test');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
select is((select count(*)::int from public.volunteer_profiles where email in ('phase7-marketing@example.test','phase7-finance@example.test')),1,'committee head sees the home unit volunteer pool only');
select is((select onboarding_status from public.volunteer_profiles where email='phase7-marketing@example.test'),'in_progress','HR profile fields are available within the unit scope');

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
insert into public.volunteer_unit_assignments(event_edition_id,volunteer_profile_id,organizational_unit_id,assignment_title,status,created_by)
select event.id,volunteer.id,marketing.id,'Cross-committee support','active','99999999-9999-4999-8999-999999999999'
from public.event_editions event
join public.volunteer_profiles volunteer on volunteer.event_edition_id=event.id and volunteer.email='phase7-finance@example.test'
join public.organizational_units marketing on marketing.event_edition_id=event.id and marketing.name='Marketing Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.volunteer_unit_assignments where assignment_title='Cross-committee support'),1,'executive HR can assign a volunteer across committees');

select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
select is((select count(*)::int from public.volunteer_profiles),2,'assigned unit coordinator can read a volunteer profile they are responsible for');
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
select is((select count(*)::int from public.volunteer_profiles),0,'ordinary members cannot read the volunteer HR pool');

select * from finish();
rollback;
