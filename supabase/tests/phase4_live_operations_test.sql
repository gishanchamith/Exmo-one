begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(10);

insert into auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values
  ('88888888-8888-4888-8888-888888888888','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase4-chair@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 4 Chair"}'),
  ('99999999-9999-4999-8999-999999999999','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase4-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 4 Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; chair_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'88888888-8888-4888-8888-888888888888') returning id into chair_membership;
  insert into public.role_assignments(membership_id,role_id)
    select chair_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'99999999-9999-4999-8999-999999999999') returning id into member_membership;
  insert into public.role_assignments(membership_id,role_id)
    select member_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'99999999-9999-4999-8999-999999999999');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
insert into public.operational_incidents(event_edition_id,organizational_unit_id,reported_by,incident_type,severity,title,description)
select event.id,unit.id,'99999999-9999-4999-8999-999999999999','facility','high','Power loss in information desk','The information desk power outlet stopped working.'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Marketing Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.operational_incidents where title='Power loss in information desk'),1,'event member can report an operations incident');
select is((select count(*)::int from public.incident_updates update_row join public.operational_incidents incident on incident.id=update_row.incident_id where incident.title='Power loss in information desk' and update_row.update_type='opened'),1,'incident is immediately added to its timeline');

select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
update public.operational_incidents set status='escalated',escalation_level=2 where title='Power loss in information desk';
select is((select status from public.operational_incidents where title='Power loss in information desk'),'escalated','operations lead can escalate an incident');
select throws_ok($$update public.operational_incidents set status='closed' where title='Power loss in information desk'$$,'23514',null,'incident cannot skip resolution before closure');
select is((select count(*)::int from public.incident_updates update_row join public.operational_incidents incident on incident.id=update_row.incident_id where incident.title='Power loss in information desk'),2,'escalation is recorded in incident history');

insert into public.operational_announcements(event_edition_id,organizational_unit_id,title,body,priority,audience,status,published_by,published_at)
select event.id,unit.id,'Main hall entrance update','Use the north entrance while the main doors are being checked.','warning','event','draft',null,null
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
update public.operational_announcements set status='published',published_by='88888888-8888-4888-8888-888888888888',published_at=now() where title='Main hall entrance update';
select is((select count(*)::int from public.operational_announcements where title='Main hall entrance update' and status='published'),1,'operations lead can publish a live announcement');
insert into public.event_readiness_checks(event_edition_id,organizational_unit_id,category,title,status)
select event.id,unit.id,'safety','Emergency radio check','ready'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.event_readiness_checks where title='Emergency radio check' and status='ready'),1,'event readiness checks support operational go/no-go reviews');

insert into public.operations_handovers(event_edition_id,organizational_unit_id,outgoing_membership_id,incoming_membership_id,created_by,open_incidents)
select outgoing.event_edition_id,outgoing.organizational_unit_id,outgoing.id,incoming.id,'88888888-8888-4888-8888-888888888888','Keep watching the power issue.'
from public.memberships outgoing join public.memberships incoming on incoming.event_edition_id=outgoing.event_edition_id and incoming.organizational_unit_id=outgoing.organizational_unit_id and incoming.user_id='99999999-9999-4999-8999-999999999999'
where outgoing.user_id='88888888-8888-4888-8888-888888888888' limit 1;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
update public.operations_handovers set status='accepted',accepted_by='99999999-9999-4999-8999-999999999999',accepted_at=now();
select is((select status from public.operations_handovers),'accepted','incoming shift owner can acknowledge a handover');

select set_config('request.jwt.claim.sub','88888888-8888-4888-8888-888888888888',true);
insert into public.emergency_contacts(event_edition_id,organizational_unit_id,name,responsibility,phone)
select event.id,unit.id,'Campus duty officer','Emergency response','+94-11-555-0110'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
insert into public.offline_fallbacks(event_edition_id,organizational_unit_id,title,instructions,printed_location,status)
select event.id,unit.id,'Radio and paper incident log','Use channel 2 and record time, location, owner, and resolution on the printed log.','Operations desk','active'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
where event.name='EXMO' and event.year=2027;
select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
select is((select count(*)::int from public.emergency_contacts where name='Campus duty officer'),1,'active emergency contacts are visible to event members');
select is((select count(*)::int from public.offline_fallbacks where title='Radio and paper incident log'),1,'active offline fallback instructions are visible to event members');

select * from finish();
rollback;
