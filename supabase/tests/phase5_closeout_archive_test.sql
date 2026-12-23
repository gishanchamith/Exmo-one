begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(14);

insert into auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase5-chair@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 5 Chair"}'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase5-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 5 Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; chair_membership uuid;
begin
  insert into public.event_editions(name,year,phase)
    values('EXMO closeout test',2027,'event_days') returning id into event_id;
  insert into public.organizational_units(event_edition_id,name,unit_type)
    values(event_id,'Executive Committee','executive') returning id into executive_id;
  insert into public.organizational_units(event_edition_id,name,unit_type,parent_id)
    values(event_id,'Marketing Committee','committee',executive_id) returning id into marketing_id;
  insert into public.roles(event_edition_id,name,description,permissions,is_system_role)
    select event_id,r.name,r.description,r.permissions,r.is_system_role from public.roles r
    join public.event_editions e on e.id=r.event_edition_id
    where e.name='EXMO' and e.year=2027 and r.name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5') returning id into chair_membership;
  insert into public.role_assignments(membership_id,role_id)
    select chair_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5');
  insert into public.notifications(event_edition_id,recipient_id,title)
    values(event_id,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5','Closeout inbox test');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',true);
select is(public.health_check(),true,'database health probe returns no event data');
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO closeout test' and year=2027),'event.archive'),'chair can archive the event');
insert into public.post_event_reports(event_edition_id,prepared_by,attendance_count,outcomes_summary,achievements,lessons,recommendations)
select id,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',1250,'Strong turnout and smooth programme','Volunteer coordination worked well','Radio coverage had gaps','Test radios and publish handovers earlier'
from public.event_editions where name='EXMO closeout test' and year=2027;
select ok(exists(select 1 from public.audit_logs where entity_type='post_event_report' and entity_id=(select id::text from public.event_editions where name='EXMO closeout test' and year=2027)), 'closeout audit uses the event primary key');
select is((select status from public.post_event_reports report join public.event_editions event on event.id=report.event_edition_id where event.name='EXMO closeout test' and event.year=2027),'draft','closeout starts as a draft');
update public.post_event_reports set status='submitted' where event_edition_id=(select id from public.event_editions where name='EXMO closeout test' and year=2027);
select ok((select submitted_at is not null from public.post_event_reports report join public.event_editions event on event.id=report.event_edition_id where event.name='EXMO closeout test' and event.year=2027),'submission timestamp is set by the database');
select throws_ok($$update public.post_event_reports set lessons='Changed after submission' where event_edition_id=(select id from public.event_editions where name='EXMO closeout test' and year=2027)$$,'23514',null,'submitted narrative is immutable');
update public.post_event_reports set status='approved',reviewed_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',review_note='Complete and ready to retain.' where event_edition_id=(select id from public.event_editions where name='EXMO closeout test' and year=2027);
select is((select status from public.post_event_reports report join public.event_editions event on event.id=report.event_edition_id where event.name='EXMO closeout test' and event.year=2027),'approved','event reviewer can approve the report');

select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb5',true);
select throws_ok($$select public.archive_event((select id from public.event_editions where name='EXMO closeout test' and year=2027))$$,'42501',null,'ordinary event member cannot archive');
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',true);
select lives_ok($$select public.archive_event((select id from public.event_editions where name='EXMO closeout test' and year=2027))$$,'approved and clear event can be archived');
select is((select phase::text from public.event_editions where name='EXMO closeout test' and year=2027),'archived','archival retains the event and marks its phase');
select ok((select is_archived and archived_at is not null and archived_by='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5' from public.event_editions where name='EXMO closeout test' and year=2027),'archive actor and time are recorded');
select throws_ok($$insert into public.event_lessons(event_edition_id,organizational_unit_id,title,created_by) select event.id,unit.id,'Late lesson','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5' from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee' where event.name='EXMO closeout test' and event.year=2027$$,'55000',null,'archived event data is read only');
select is((select count(*)::int from public.audit_logs where entity_type='event_edition' and action='archived' and entity_id=(select id::text from public.event_editions where name='EXMO closeout test' and year=2027)),1,'archival is present in audit history');
update public.notifications set read_at=now() where title='Closeout inbox test';
select ok((select read_at is not null from public.notifications where title='Closeout inbox test'),'reading an archived event notification remains possible');

select * from finish();
rollback;
