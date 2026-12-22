begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase8-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 8 Committee Head"}'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase8-officer@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 8 Executive Officer"}'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase8-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 8 Ordinary Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; head_membership uuid; officer_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and unit_type='executive' limit 1;
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,marketing_id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') returning id into head_membership;
  insert into public.role_assignments(membership_id,role_id) select head_membership,id from public.roles where event_edition_id=event_id and name='Committee Head';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,executive_id,'cccccccc-cccc-4ccc-8ccc-cccccccccccc') returning id into officer_membership;
  insert into public.role_assignments(membership_id,role_id) select officer_membership,id from public.roles where event_edition_id=event_id and name='Executive Officer';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(event_id,marketing_id,'dddddddd-dddd-4ddd-8ddd-dddddddddddd') returning id into member_membership;
  insert into public.role_assignments(membership_id,role_id) select member_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
select lives_ok($$select public.save_unit_drive_folder_link((select id from public.organizational_units where name='Marketing Committee' and event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027)),'https://drive.google.com/drive/folders/exmo-marketing')$$,'committee head can attach their committee folder');
select is((select drive_folder_url from public.organizational_units where name='Marketing Committee' and event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027)),'https://drive.google.com/drive/folders/exmo-marketing','committee folder link is stored');

select set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
select lives_ok($$select public.save_unit_drive_folder_link((select id from public.organizational_units where name='Finance Committee' and event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027)),'https://drive.google.com/drive/folders/exmo-finance')$$,'executive officer can attach a committee folder');

select set_config('request.jwt.claim.sub','dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
select throws_ok($$select public.save_unit_drive_folder_link((select id from public.organizational_units where name='Marketing Committee' and event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027)),'https://drive.google.com/drive/folders/unauthorized')$$,'42501',null,'ordinary member cannot change a committee folder');

select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',true);
select throws_ok($$select public.save_unit_drive_folder_link((select id from public.organizational_units where name='Marketing Committee' and event_edition_id=(select id from public.event_editions where name='EXMO' and year=2027)),'https://example.test/not-drive')$$,'22023',null,'only Drive folder URLs are accepted');
select lives_ok($$insert into public.committee_meetings(event_edition_id,organizational_unit_id,title,meeting_at,google_calendar_event_url) select event.id,unit.id,'Phase 8 Calendar link test',now(),'https://calendar.google.com/calendar/event?eid=phase8' from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id where event.name='EXMO' and event.year=2027 and unit.name='Marketing Committee'$$,'committee meeting accepts a Google Calendar event URL');
select throws_ok($$insert into public.committee_meetings(event_edition_id,organizational_unit_id,title,meeting_at,google_calendar_event_url) select event.id,unit.id,'Phase 8 invalid Calendar link test',now(),'https://example.test/calendar' from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id where event.name='EXMO' and event.year=2027 and unit.name='Marketing Committee'$$,'23514',null,'committee meeting rejects non-Google Calendar URLs');

select * from finish();
rollback;
