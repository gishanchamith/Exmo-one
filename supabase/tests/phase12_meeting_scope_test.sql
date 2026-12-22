begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(6);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('12111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase12-meeting-head@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 12 Committee Head"}'),
  ('12222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase12-meeting-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 12 Subcommittee Member"}'),
  ('12333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase12-meeting-outsider@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 12 Unassigned Viewer"}');

do $$
declare
  event_id uuid;
  marketing_id uuid;
  finance_id uuid;
  design_id uuid;
  head_membership uuid;
begin
  select id into strict event_id from public.event_editions where name = 'EXMO' and year = 2027;
  select id into strict marketing_id from public.organizational_units where event_edition_id = event_id and name = 'Marketing Committee';
  select id into strict finance_id from public.organizational_units where event_edition_id = event_id and name = 'Finance Committee';
  select id into strict design_id from public.organizational_units where event_edition_id = event_id and parent_id = marketing_id and name = 'Design';

  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, marketing_id, '12111111-1111-4111-8111-111111111111') returning id into head_membership;
  insert into public.role_assignments(membership_id, role_id)
  select head_membership, role.id from public.roles role
  where role.event_edition_id = event_id and role.name = 'Committee Head';
  insert into public.memberships(event_edition_id, organizational_unit_id, user_id)
  values (event_id, design_id, '12222222-2222-4222-8222-222222222222');

  insert into public.committee_meetings(id,event_edition_id,organizational_unit_id,title,meeting_at)
  values
    ('12aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', event_id, design_id, 'Phase 12 Design meeting', now()),
    ('12bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', event_id, finance_id, 'Phase 12 Finance meeting', now());
  insert into public.meeting_discussion_items(id,meeting_id,topic)
  values
    ('12cccccc-cccc-4ccc-8ccc-cccccccccccc','12aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Scope test topic'),
    ('12dddddd-dddd-4ddd-8ddd-dddddddddddd','12bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Finance scope test topic');
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','12111111-1111-4111-8111-111111111111',true);
select is((select count(*)::int from public.committee_meetings where id='12aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'committee head can read a descendant subcommittee meeting');
select is((select count(*)::int from public.meeting_discussion_items where meeting_id='12aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'committee head can read descendant meeting topics');

select set_config('request.jwt.claim.sub','12222222-2222-4222-8222-222222222222',true);
select is((select count(*)::int from public.committee_meetings where id='12aaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),1,'subcommittee member can read its own meeting');
select is((select count(*)::int from public.committee_meetings where id='12bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'subcommittee member can read a different committee meeting');
select set_config('request.jwt.claim.sub','12333333-3333-4333-8333-333333333333',true);
select is((select count(*)::int from public.committee_meetings where id='12bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'signed-in account without committee membership can read a meeting');
select is((select count(*)::int from public.meeting_discussion_items where meeting_id='12bbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),1,'signed-in account can read meeting topics and decisions');

select * from finish();
rollback;
