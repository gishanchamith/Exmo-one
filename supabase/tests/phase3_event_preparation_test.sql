begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(13);

insert into auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values
  ('66666666-6666-4666-8666-666666666666','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase3-chair@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 3 Chair"}'),
  ('77777777-7777-4777-8777-777777777777','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase3-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 3 Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; chair_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'66666666-6666-4666-8666-666666666666') returning id into chair_membership;
  insert into public.role_assignments(membership_id,role_id)
    select chair_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'77777777-7777-4777-8777-777777777777') returning id into member_membership;
  insert into public.role_assignments(membership_id,role_id)
    select member_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-4666-8666-666666666666',true);
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027),'eventprep.manage'),'chair can manage event preparation');

insert into public.event_spaces(event_edition_id,organizational_unit_id,name,space_type,capacity)
select event.id,unit.id,'Main Exhibition Hall','hall',500 from public.event_editions event
join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.event_spaces where name='Main Exhibition Hall'),1,'event manager can add a venue');
insert into public.programme_sessions(event_edition_id,organizational_unit_id,venue_space_id,title,starts_at,ends_at,timezone_name,status)
select event.id,unit.id,space.id,'Event opening ceremony',now()+interval '1 day',now()+interval '1 day 1 hour','Asia/Colombo','confirmed'
from public.event_editions event
join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
join public.event_spaces space on space.event_edition_id=event.id and space.name='Main Exhibition Hall'
where event.name='EXMO' and event.year=2027;
select throws_ok($$insert into public.programme_sessions(event_edition_id,organizational_unit_id,venue_space_id,title,starts_at,ends_at) select session.event_edition_id,session.organizational_unit_id,session.venue_space_id,'Overlapping session',session.starts_at+interval '30 minutes',session.ends_at+interval '30 minutes' from public.programme_sessions session where session.title='Event opening ceremony'$$,'23P01',null,'overlapping programme bookings at the same space are rejected');

insert into public.resource_inventory(event_edition_id,organizational_unit_id,name,category,quantity_total)
select event.id,unit.id,'Wireless microphone','av',2 from public.event_editions event
join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.resource_inventory where name='Wireless microphone'),1,'unit resource inventory can be recorded');
insert into public.resource_allocations(event_edition_id,resource_item_id,venue_space_id,quantity,starts_at,ends_at)
select resource.event_edition_id,resource.id,space.id,2,now()+interval '1 day',now()+interval '1 day 1 hour'
from public.resource_inventory resource join public.event_spaces space on space.event_edition_id=resource.event_edition_id
where resource.name='Wireless microphone' and space.name='Main Exhibition Hall';
select throws_ok($$insert into public.resource_allocations(event_edition_id,resource_item_id,venue_space_id,quantity,starts_at,ends_at) select resource.event_edition_id,resource.id,space.id,1,now()+interval '1 day 30 minutes',now()+interval '1 day 2 hours' from public.resource_inventory resource join public.event_spaces space on space.event_edition_id=resource.event_edition_id where resource.name='Wireless microphone' and space.name='Main Exhibition Hall'$$,'23514',null,'resource reservations cannot exceed overlapping stock');

insert into public.volunteer_profiles(event_edition_id,organizational_unit_id,user_id,full_name,email)
select event.id,unit.id,'77777777-7777-4777-8777-777777777777','Test Shift Volunteer','phase3-volunteer@example.test'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.volunteer_profiles where email='phase3-volunteer@example.test'),1,'event volunteer profile is stored with restricted access');
insert into public.volunteer_shifts(event_edition_id,organizational_unit_id,title,starts_at,ends_at,capacity)
select event.id,unit.id,'Morning information desk',now()+interval '1 day',now()+interval '1 day 1 hour',1
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
insert into public.volunteer_shift_assignments(event_edition_id,volunteer_profile_id,shift_id)
select volunteer.event_edition_id,volunteer.id,shift.id from public.volunteer_profiles volunteer join public.volunteer_shifts shift on shift.event_edition_id=volunteer.event_edition_id
where volunteer.email='phase3-volunteer@example.test' and shift.title='Morning information desk';
select is((select count(*)::int from public.volunteer_shift_assignments),1,'volunteer can be assigned to an open shift');
insert into public.volunteer_shifts(event_edition_id,organizational_unit_id,title,starts_at,ends_at,capacity)
select event.id,unit.id,'Concurrent registration desk',now()+interval '1 day 30 minutes',now()+interval '1 day 2 hours',1
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select throws_ok($$insert into public.volunteer_shift_assignments(event_edition_id,volunteer_profile_id,shift_id) select volunteer.event_edition_id,volunteer.id,shift.id from public.volunteer_profiles volunteer join public.volunteer_shifts shift on shift.event_edition_id=volunteer.event_edition_id where volunteer.email='phase3-volunteer@example.test' and shift.title='Concurrent registration desk'$$,'23514',null,'volunteer cannot be assigned overlapping shifts');

insert into public.exhibitors(event_edition_id,organizational_unit_id,organization_name,contact_name,contact_email,assigned_space_id,booth_label,drive_url)
select event.id,unit.id,'Community Robotics Club','Alex Example','robotics@example.test',space.id,'A-01','https://drive.google.com/drive/folders/test'
from public.event_editions event
join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
join public.event_spaces space on space.event_edition_id=event.id and space.name='Main Exhibition Hall'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.exhibitors where organization_name='Community Robotics Club'),1,'exhibition application stores a booth and Drive reference');
insert into public.exhibitor_readiness_items(event_edition_id,exhibitor_id,code,label)
select event_edition_id,id,'safety','Safety checklist confirmed' from public.exhibitors where organization_name='Community Robotics Club';
select is((select count(*)::int from public.exhibitor_readiness_items where code='safety'),1,'exhibitor readiness checks are linked to their event');

insert into public.sponsors(event_edition_id,organizational_unit_id,organization_name,tier,commitment_summary)
select event.id,unit.id,'Example Community Partner','Community','Provide a demonstration booth and logo artwork'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
insert into public.sponsor_deliverables(event_edition_id,sponsor_id,title,due_on)
select event_edition_id,id,'Add approved logo to programme',current_date+14 from public.sponsors where organization_name='Example Community Partner';
select is((select count(*)::int from public.sponsor_deliverables where title='Add approved logo to programme'),1,'sponsor deliverables can be scheduled without copying financial data');

select set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
select is((select count(*)::int from public.exhibitors where organization_name='Community Robotics Club'),0,'exhibitor contact data is hidden from unrelated unit members');
select is((select count(*)::int from public.programme_sessions where title='Event opening ceremony'),1,'confirmed programme remains visible to event members');

select * from finish();
rollback;
