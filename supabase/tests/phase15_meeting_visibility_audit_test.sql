begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('15111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase15-meeting-creator@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 15 Meeting Creator"}'),
  ('15222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase15-meeting-editor@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 15 Meeting Editor"}'),
  ('15333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase15-meeting-viewer@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 15 Meeting Viewer"}'),
  ('15444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase15-committee-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 15 Committee Head"}'),
  ('15555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase15-assistant-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 15 Assistant Committee Head"}');

do $$
declare
  event_id uuid;
  executive_id uuid;
  marketing_id uuid;
  creator_membership uuid;
  editor_membership uuid;
  head_membership uuid;
  assistant_membership uuid;
begin
  select id into strict event_id from public.event_editions where name = 'EXMO' and year = 2027;
  select id into strict executive_id from public.organizational_units where event_edition_id = event_id and name = 'Executive Committee';
  select id into strict marketing_id from public.organizational_units where event_edition_id = event_id and name = 'Marketing Committee';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, executive_id, '15111111-1111-4111-8111-111111111111') returning id into creator_membership;
  insert into public.role_assignments(membership_id, role_id)
  select creator_membership, id from public.roles where event_edition_id = event_id and name = 'Chairperson';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '15222222-2222-4222-8222-222222222222') returning id into editor_membership;
  insert into public.role_assignments(membership_id, role_id)
  select editor_membership, id from public.roles where event_edition_id = event_id and name = 'Committee Head';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '15444444-4444-4444-8444-444444444444') returning id into head_membership;
  insert into public.role_assignments(membership_id, role_id)
  select head_membership, id from public.roles where event_edition_id = event_id and name = 'Committee Head';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '15555555-5555-4555-8555-555555555555') returning id into assistant_membership;
  insert into public.role_assignments(membership_id, role_id)
  select assistant_membership, id from public.roles where event_edition_id = event_id and name = 'Assistant Committee Head';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','15111111-1111-4111-8111-111111111111',true);
insert into public.committee_meetings(id,event_edition_id,organizational_unit_id,title,meeting_at,created_by)
select '15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',event.id,unit.id,'Phase 15 audited meeting',now(),'15333333-3333-4333-8333-333333333333'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id
where event.name='EXMO' and event.year=2027 and unit.name='Marketing Committee';
insert into public.committee_meetings(id,event_edition_id,organizational_unit_id,title,meeting_at,created_by)
select '15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',event.id,unit.id,'Phase 15 Executive Committee meeting',now(),'15111111-1111-4111-8111-111111111111'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id
where event.name='EXMO' and event.year=2027 and unit.name='Executive Committee';
insert into public.meeting_discussion_items(meeting_id,topic,discussion,decision)
values ('15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Executive committee review','Reviewed cross-committee progress.','Follow-up shared with committee heads.');
select is((select created_by::text from public.committee_meetings where id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'15111111-1111-4111-8111-111111111111','database records the authenticated meeting creator');
insert into public.meeting_discussion_items(meeting_id,topic,discussion,decision)
values ('15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Audit topic','Review action ownership.','Confirm the committee owner.');
insert into public.meeting_action_items(meeting_id,title,created_by)
values ('15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Phase 15 audit action','15111111-1111-4111-8111-111111111111');
insert into public.meeting_drive_links(meeting_id,title,link_type,url,added_by)
values ('15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Phase 15 audit folder','folder','https://drive.google.com/drive/folders/phase15','15111111-1111-4111-8111-111111111111');
select is((select updated_by::text from public.committee_meetings where id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'15111111-1111-4111-8111-111111111111','editing a meeting child record updates the parent editor audit');

select set_config('request.jwt.claim.sub','15222222-2222-4222-8222-222222222222',true);
update public.committee_meetings set summary='Updated by the committee head.' where id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((select updated_by::text from public.committee_meetings where id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),'15222222-2222-4222-8222-222222222222','database records the last authenticated editor');
select is((select created_by_name || ' / ' || updated_by_name from public.get_committee_meeting_audit(array['15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']::uuid[])),'Phase 15 Meeting Creator / Phase 15 Meeting Editor','audit lookup returns creator and editor display names');

select set_config('request.jwt.claim.sub','15333333-3333-4333-8333-333333333333',true);
select is((select count(*)::int from public.committee_meetings where id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'any signed-in account can read the meeting report');
select is((select count(*)::int from public.meeting_discussion_items where meeting_id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'any signed-in account can read meeting notes');
select is((select count(*)::int from public.meeting_action_items where meeting_id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
  + (select count(*)::int from public.meeting_drive_links where meeting_id='15aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),2,'any signed-in account can read actions and Drive materials');

select set_config('request.jwt.claim.sub','15444444-4444-4444-8444-444444444444',true);
select is((select count(*)::int from public.committee_meetings where id='15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'committee head can read the Executive Committee meeting');
select is((select count(*)::int from public.meeting_discussion_items where meeting_id='15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'committee head can read Executive Committee meeting details');

select set_config('request.jwt.claim.sub','15555555-5555-4555-8555-555555555555',true);
select is((select count(*)::int from public.committee_meetings where id='15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'assistant committee head can read the Executive Committee meeting');
select is((select count(*)::int from public.meeting_discussion_items where meeting_id='15bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'assistant committee head can read Executive Committee meeting details');

select set_config('request.jwt.claim.sub','15333333-3333-4333-8333-333333333333',true);
select ok(not has_table_privilege('authenticated','public.meeting_attendance','select')
  and not has_table_privilege('authenticated','public.meeting_attendance','insert')
  and not has_table_privilege('authenticated','public.meeting_attendance','update')
  and not has_table_privilege('authenticated','public.meeting_attendance','delete')
  and not has_table_privilege('anon','public.meeting_attendance','select')
  and not has_table_privilege('anon','public.meeting_attendance','insert')
  and not has_table_privilege('anon','public.meeting_attendance','update')
  and not has_table_privilege('anon','public.meeting_attendance','delete'), 'attendance records are no longer available through client APIs');

select * from finish();
rollback;
