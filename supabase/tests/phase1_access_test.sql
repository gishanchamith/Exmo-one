begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(20);

-- The standard seed creates the event and base roles. All test identities and records roll back.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('11111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','chair@example.test','',now(),now(),now(),'{}','{"full_name":"Demo Chair"}'),
  ('22222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','member@example.test','',now(),now(),now(),'{}','{"full_name":"Demo Member"}'),
  ('33333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','owner@example.test','',now(),now(),now(),'{}','{"full_name":"Demo Owner"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; chair_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name = 'EXMO' and year = 2027;
  select id into executive_id from public.organizational_units where event_edition_id = event_id and name = 'Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id = event_id and name = 'Marketing Committee';
  insert into public.memberships (event_edition_id, organizational_unit_id, user_id)
  values (event_id, executive_id, '11111111-1111-4111-8111-111111111111') returning id into chair_membership;
  insert into public.role_assignments (membership_id, role_id)
  select chair_membership, id from public.roles where event_edition_id = event_id and name = 'Chairperson';
  insert into public.memberships (event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '22222222-2222-4222-8222-222222222222') returning id into member_membership;
  insert into public.role_assignments (membership_id, role_id)
  select member_membership, id from public.roles where event_edition_id = event_id and name = 'Committee Member';
  insert into public.memberships (event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '33333333-3333-4333-8333-333333333333');
end $$;

select is((select count(*)::int from public.profiles where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333')), 3, 'auth trigger creates profiles');

set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027), 'organization.manage'), 'chair has event organization permission');
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027), 'tasks.manage'), 'chair has event task permission');
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027), 'meetings.manage'), 'chair has event meeting permission');

insert into public.organizational_units (event_edition_id,parent_id,name,unit_type)
select e.id,u.id,'Test Working Group','working_group'
from public.event_editions e join public.organizational_units u on u.event_edition_id=e.id
where e.name='EXMO' and e.year=2027 and u.name='Executive Committee';
select is((select count(*)::int from public.organizational_units where name='Test Working Group'),1,'event manager can create a child organizational unit');
select throws_ok(
  $$update public.organizational_units set parent_id=(select id from public.organizational_units where name='Test Working Group') where name='Executive Committee'$$,
  '23514', null, 'circular organization hierarchy is rejected'
);

insert into public.tasks (event_edition_id, organizational_unit_id, owner_id, created_by, title, status)
select e.id, u.id, '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Prepare invitation design', 'assigned'
from public.event_editions e join public.organizational_units u on u.event_edition_id=e.id
where e.name='EXMO' and e.year=2027 and u.name='Marketing Committee';
select is((select count(*)::int from public.tasks where title='Prepare invitation design'), 1, 'authorized chair can assign a task to an active unit member');
insert into public.tasks (event_edition_id, organizational_unit_id, owner_id, created_by, title, status)
select e.id, u.id, '33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'Launch campaign', 'assigned'
from public.event_editions e join public.organizational_units u on u.event_edition_id=e.id
where e.name='EXMO' and e.year=2027 and u.name='Marketing Committee';
insert into public.task_dependencies (task_id,depends_on_task_id)
select (select id from public.tasks where title='Prepare invitation design'),(select id from public.tasks where title='Launch campaign');
select is((select count(*)::int from public.task_dependencies),1,'task dependency can be recorded');
select throws_ok(
  $$insert into public.task_dependencies (task_id,depends_on_task_id) select (select id from public.tasks where title='Launch campaign'),(select id from public.tasks where title='Prepare invitation design')$$,
  '23514', null, 'circular task dependency is rejected'
);

insert into public.committee_meetings (event_edition_id,organizational_unit_id,title,meeting_at,summary,created_by)
select e.id,u.id,'Marketing Committee Weekly Meeting',now(),'Reviewed campaign, event promotion, and open actions.','11111111-1111-4111-8111-111111111111'
from public.event_editions e join public.organizational_units u on u.event_edition_id=e.id
where e.name='EXMO' and e.year=2027 and u.name='Marketing Committee';
select is((select count(*)::int from public.committee_meetings where title='Marketing Committee Weekly Meeting'),1,'chair can create a committee meeting report');
insert into public.meeting_discussion_items (meeting_id,topic,discussion,decision)
select id,'Promotion plan','Discussed event promotion dates.','Publish the first announcement next week.'
from public.committee_meetings where title='Marketing Committee Weekly Meeting';
select is((select count(*)::int from public.meeting_discussion_items where topic='Promotion plan'),1,'meeting discussion and decision can be recorded');
insert into public.meeting_attendance (meeting_id,membership_id,attendance_status)
select meeting.id,membership.id,'present'
from public.committee_meetings meeting
join public.memberships membership on membership.user_id='33333333-3333-4333-8333-333333333333'
  and membership.organizational_unit_id=meeting.organizational_unit_id
where meeting.title='Marketing Committee Weekly Meeting';
select is((select count(*)::int from public.meeting_attendance),1,'unit member attendance can be recorded');
insert into public.meeting_action_items (meeting_id,title,assigned_membership_id,due_on,created_by)
select meeting.id,'Prepare the promotion schedule',membership.id,current_date+7,'11111111-1111-4111-8111-111111111111'
from public.committee_meetings meeting
join public.memberships membership on membership.user_id='33333333-3333-4333-8333-333333333333'
  and membership.organizational_unit_id=meeting.organizational_unit_id
where meeting.title='Marketing Committee Weekly Meeting';
select is((select count(*)::int from public.meeting_action_items where title='Prepare the promotion schedule'),1,'meeting action can be assigned to a unit member');
insert into public.meeting_drive_links (meeting_id,title,link_type,url,added_by)
select id,'Promotion planning folder','folder','https://drive.google.com/drive/folders/test','11111111-1111-4111-8111-111111111111'
from public.committee_meetings where title='Marketing Committee Weekly Meeting';
select is((select count(*)::int from public.meeting_drive_links),1,'meeting can reference a Google Drive file');

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select is((select count(*)::int from public.tasks where title='Prepare invitation design'), 1, 'event member can read event task');
select is((select count(*)::int from public.committee_meetings where title='Marketing Committee Weekly Meeting'),1,'unit member can read committee meeting reports');
update public.tasks set status='completed', completed_at=now(), progress=100 where title='Prepare invitation design';
select is((select status::text from public.tasks where title='Prepare invitation design'), 'assigned', 'non-owner cannot update another member task');

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
update public.meeting_action_items set status='done',completed_at=now() where title='Prepare the promotion schedule';
select is((select status from public.meeting_action_items where title='Prepare the promotion schedule'),'done','assigned unit member can complete meeting action');
update public.tasks set status='in_progress' where title='Prepare invitation design';
select is((select status::text from public.tasks where title='Prepare invitation design'), 'in_progress', 'task owner can start an assigned task');
update public.tasks set status='completed' where title='Prepare invitation design';
select is((select status::text from public.tasks where title='Prepare invitation design'), 'completed', 'task owner can complete a task without review');

select * from finish();
rollback;
