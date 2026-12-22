begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(12);

insert into auth.users (id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
values
  ('44444444-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase2-chair@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 2 Chair"}'),
  ('55555555-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','phase2-member@example.test','',now(),now(),now(),'{}','{"full_name":"Phase 2 Member"}');

do $$
declare event_id uuid; executive_id uuid; marketing_id uuid; chair_membership uuid; member_membership uuid;
begin
  select id into event_id from public.event_editions where name='EXMO' and year=2027;
  select id into executive_id from public.organizational_units where event_edition_id=event_id and name='Executive Committee';
  select id into marketing_id from public.organizational_units where event_edition_id=event_id and name='Marketing Committee';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,executive_id,'44444444-4444-4444-8444-444444444444') returning id into chair_membership;
  insert into public.role_assignments(membership_id,role_id)
    select chair_membership,id from public.roles where event_edition_id=event_id and name='Chairperson';
  insert into public.memberships(event_edition_id,organizational_unit_id,user_id)
    values(event_id,marketing_id,'55555555-5555-4555-8555-555555555555') returning id into member_membership;
  insert into public.role_assignments(membership_id,role_id)
    select member_membership,id from public.roles where event_edition_id=event_id and name='Committee Member';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select ok(app_private.has_event_permission((select id from public.event_editions where name='EXMO' and year=2027),'requests.manage'),'chair can manage cross-unit requests');

insert into public.coordination_requests(event_edition_id,requesting_unit_id,receiving_unit_id,title,details,requester_id,requesting_owner_membership_id)
select event.id,executive.id,marketing.id,'Confirm event power needs','Please provide the final electrical load requirements.','44444444-4444-4444-8444-444444444444',membership.id
from public.event_editions event
join public.organizational_units executive on executive.event_edition_id=event.id and executive.name='Executive Committee'
join public.organizational_units marketing on marketing.event_edition_id=event.id and marketing.name='Marketing Committee'
join public.memberships membership on membership.event_edition_id=event.id and membership.organizational_unit_id=executive.id and membership.user_id='44444444-4444-4444-8444-444444444444'
where event.name='EXMO' and event.year=2027;
select is((select count(*)::int from public.coordination_requests where title='Confirm event power needs'),1,'request is visible to its participant units');
select is((select count(*)::int from public.request_status_history history join public.coordination_requests request on request.id=history.request_id where request.title='Confirm event power needs' and history.to_status='submitted'),1,'request creation is written to status history');
select throws_ok($$update public.coordination_requests set status='completed' where title='Confirm event power needs'$$,'23514',null,'invalid request transition is rejected');
insert into public.request_comments(request_id,author_id,body) select id,'44444444-4444-4444-8444-444444444444','Please share the venue specification.' from public.coordination_requests where title='Confirm event power needs';
select is((select count(*)::int from public.request_comments),1,'request participants can add a discussion comment');
insert into public.request_approvals(request_id,approver_membership_id)
select request.id,membership.id from public.coordination_requests request
join public.memberships membership on membership.user_id='55555555-5555-4555-8555-555555555555' and membership.organizational_unit_id=request.receiving_unit_id
where request.title='Confirm event power needs';
select is((select count(*)::int from public.request_approvals),1,'authorized reviewer can assign approval to receiving unit member');

select set_config('request.jwt.claim.sub','55555555-5555-4555-8555-555555555555',true);
update public.request_approvals set status='approved',rationale='Requirements confirmed.',decided_by='55555555-5555-4555-8555-555555555555',decided_at=now();
select is((select status from public.request_approvals),'approved','assigned approver can decide and rationale is stored');
insert into public.risks_and_issues(event_edition_id,organizational_unit_id,record_type,title,description,probability,impact,reported_by)
select event.id,unit.id,'risk','Venue power capacity','Venue load capacity is not yet confirmed.',3,4,'55555555-5555-4555-8555-555555555555'
from public.event_editions event join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Marketing Committee'
where event.name='EXMO' and event.year=2027;
select is((select risk_score::int from public.risks_and_issues where title='Venue power capacity'),12,'risk score is derived from probability times impact');

select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
insert into public.weekly_reports(event_edition_id,organizational_unit_id,period_start,period_end,summary,submitted_by_membership_id)
select event.id,unit.id,current_date-7,current_date,'Weekly readiness update',membership.id
from public.event_editions event
join public.organizational_units unit on unit.event_edition_id=event.id and unit.name='Executive Committee'
join public.memberships membership on membership.event_edition_id=event.id and membership.organizational_unit_id=unit.id and membership.user_id='44444444-4444-4444-8444-444444444444'
where event.name='EXMO' and event.year=2027;
update public.weekly_reports set status='submitted',submitted_at=now(),metric_snapshot='{"tasks":{"total":0},"open_risks":0}'::jsonb where summary='Weekly readiness update';
select is((select status from public.weekly_reports where summary='Weekly readiness update'),'submitted','weekly report can be submitted with a metric snapshot');
select throws_ok($$update public.weekly_reports set summary='Changed after submission' where summary='Weekly readiness update'$$,'23514',null,'submitted weekly report narrative is immutable');

select ok(not has_table_privilege('authenticated','public.budget_system_references','select')
  and not has_table_privilege('authenticated','public.budget_system_references','insert')
  and not has_table_privilege('authenticated','public.budget_system_references','update')
  and not has_table_privilege('authenticated','public.budget_system_references','delete')
  and not has_table_privilege('anon','public.budget_system_references','select')
  and not has_table_privilege('anon','public.budget_system_references','insert')
  and not has_table_privilege('anon','public.budget_system_references','update')
  and not has_table_privilege('anon','public.budget_system_references','delete'), 'budget reference records are no longer available through client APIs');

reset role;
select ok(not exists (select 1 from public.roles where permissions ? 'budget.read' or permissions ? 'budget.manage'), 'budget permissions are removed from role definitions');

select * from finish();
rollback;
