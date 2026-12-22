begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase9-marketing-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 9 Marketing Head"}'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase9-finance-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 9 Finance Head"}'),
  ('abababab-abab-4bab-8bab-abababababab','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase9-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 9 Ordinary Member"}');

do $$
declare event_id uuid; marketing_id uuid; finance_id uuid; marketing_membership uuid; finance_membership uuid; ordinary_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  select id into finance_id from public.organizational_units where event_edition_id=event_id and name='Finance Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,marketing_id,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee') returning id into marketing_membership;
  insert into public.role_assignments(membership_id,role_id) select marketing_membership,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,finance_id,'ffffffff-ffff-4fff-8fff-ffffffffffff') returning id into finance_membership;
  insert into public.role_assignments(membership_id,role_id) select finance_membership,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,marketing_id,'abababab-abab-4bab-8bab-abababababab') returning id into ordinary_membership;
  insert into public.role_assignments(membership_id,role_id) select ordinary_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
  insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,full_name,email)
    values(event_id,marketing_id,'Phase 9 Marketing Volunteer','phase9-marketing-volunteer@example.test'),
      (event_id,finance_id,'Phase 9 Finance Volunteer','phase9-finance-volunteer@example.test');
end $$;

select set_config('test.phase9_event', (select id::text from public.event_editions where name='EXMO' and year=2027), true);
select set_config('test.phase9_marketing_volunteer', (select id::text from public.volunteer_profiles where email='phase9-marketing-volunteer@example.test'), true);

set local role authenticated;
select set_config('request.jwt.claim.sub','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',true);
select lives_ok($$insert into public.volunteer_training_records(event_edition_id,volunteer_profile_id,training_name,due_on,created_by) select volunteer.event_edition_id,volunteer.id,'Volunteer safety orientation',current_date + 7,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' from public.volunteer_profiles volunteer where volunteer.email='phase9-marketing-volunteer@example.test'$$,'unit HR can assign volunteer training');
select is((select count(*)::int from public.volunteer_training_records training join public.volunteer_profiles volunteer on volunteer.id=training.volunteer_profile_id where volunteer.email='phase9-marketing-volunteer@example.test'),1,'unit HR can read its training record');
select is((select count(*)::int from public.audit_logs where actor_id='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' and entity_type='volunteer_training' and action='insert'),1,'training assignment is written to the audit log');
select throws_ok($$insert into public.volunteer_training_records(event_edition_id,volunteer_profile_id,training_name,status) select volunteer.event_edition_id,volunteer.id,'Incomplete completion','complete' from public.volunteer_profiles volunteer where volunteer.email='phase9-marketing-volunteer@example.test'$$,'23514',null,'completed training requires a completion date');

select set_config('request.jwt.claim.sub','ffffffff-ffff-4fff-8fff-ffffffffffff',true);
select is((select count(*)::int from public.volunteer_training_records training join public.volunteer_profiles volunteer on volunteer.id=training.volunteer_profile_id where volunteer.email='phase9-marketing-volunteer@example.test'),0,'another committee cannot read the training record');
select throws_ok($$insert into public.volunteer_training_records(event_edition_id,volunteer_profile_id,training_name) values(current_setting('test.phase9_event')::uuid,current_setting('test.phase9_marketing_volunteer')::uuid,'Unauthorized training')$$,'42501',null,'another committee cannot assign training');

select set_config('request.jwt.claim.sub','abababab-abab-4bab-8bab-abababababab',true);
select is((select count(*)::int from public.volunteer_training_records),0,'ordinary members cannot read HR training records');

select * from finish();
rollback;
