begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;
select plan(1);
insert into auth.users (id,instance_id,aud,role,email,email_confirmed_at,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
select id,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',id::text||'@example.test',now(),now(),now(),'{}','{}'
from unnest(array['64000000-0000-4000-8000-000000000001','64000000-0000-4000-8000-000000000002','64000000-0000-4000-8000-000000000003','64000000-0000-4000-8000-000000000004']::uuid[]) id;
do $fixture$
declare e uuid; u uuid; m uuid; x record;
begin
  select id into strict e from public.event_editions where name='EXMO' and year=2027;
  for x in select * from (values ('64000000-0000-4000-8000-000000000001','Finance Committee','Committee Head'),('64000000-0000-4000-8000-000000000002','Compliance','Subcommittee Member'),('64000000-0000-4000-8000-000000000003','Compliance','Subcommittee Lead'),('64000000-0000-4000-8000-000000000004','Marketing Committee','Committee Head')) v(uid,unit_name,role_name)
  loop
    select id into strict u from public.organizational_units where event_edition_id=e and name=x.unit_name;
    insert into public.memberships(event_edition_id,organizational_unit_id,user_id) values(e,u,x.uid::uuid) returning id into m;
    insert into public.role_assignments(membership_id,role_id) select m,id from public.roles where event_edition_id=e and name=x.role_name;
  end loop;
end $fixture$;
set local role authenticated;
select set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000001',true);
do $check$
declare e uuid; compliance uuid; finance uuid; marketing uuid; t uuid; r uuid; m uuid; risk uuid;
begin
  select id into strict e from public.event_editions where name='EXMO' and year=2027;
  select id into strict compliance from public.organizational_units where event_edition_id=e and name='Compliance';
  select id into strict finance from public.organizational_units where event_edition_id=e and name='Finance Committee';
  select id into strict marketing from public.organizational_units where event_edition_id=e and name='Marketing Committee';
  if not exists(select 1 from public.get_committee_delivery_summary(e) where committee_unit_id=marketing) then
    raise exception 'Committee head should see cross-committee scorecards';
  end if;
  insert into public.tasks(event_edition_id,organizational_unit_id,title,owner_id,reviewer_id,created_by,status,requires_review)
    values(e,compliance,'Test committee work','64000000-0000-4000-8000-000000000002','64000000-0000-4000-8000-000000000003',auth.uid(),'assigned',true) returning id into strict t;
  insert into public.milestones(event_edition_id,organizational_unit_id,name,due_on)
    values(e,compliance,'Test milestone',current_date+7) returning id into strict m;
  update public.milestones set completed_at=now() where id=m;
  if not exists(select 1 from public.milestones where id=m and completed_at is not null and project_id is null) then raise exception 'Milestone completion failed'; end if;
  insert into public.coordination_requests(event_edition_id,requesting_unit_id,receiving_unit_id,title,details,requester_id)
    values(e,finance,marketing,'Test request','Test requested deliverable',auth.uid()) returning id into strict r;
  begin
    update public.coordination_requests set status='accepted' where id=r;
    raise exception 'Sender should not accept its request';
  exception when insufficient_privilege then null; end;
  insert into public.risks_and_issues(event_edition_id,organizational_unit_id,record_type,title,description,reported_by)
    values(e,compliance,'risk','Test risk','Test risk description',auth.uid()) returning id into strict risk;
  update public.risks_and_issues set status='resolved',resolved_at=now() where id=risk;
  if not exists(select 1 from public.risks_and_issues where id=risk and status='resolved') then raise exception 'Risk update failed'; end if;
  perform set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000002',true);
  if not exists(select 1 from public.notifications where href='/my-tasks?task='||t and title='Task assigned to you') then
    raise exception 'Assignee did not receive the task notification';
  end if;
  if exists(select 1 from public.get_committee_delivery_summary(e) where committee_unit_id<>finance)
    or not exists(select 1 from public.get_committee_delivery_summary(e) where committee_unit_id=finance and my_committee) then
    raise exception 'Ordinary members should see their own committee scorecard only';
  end if;
  update public.notifications set read_at=now() where href='/my-tasks?task='||t and read_at is null;
  if has_column_privilege('authenticated','public.notifications','title','update')
    or not has_column_privilege('authenticated','public.notifications','read_at','update') then
    raise exception 'Inbox recipients should be able to change read state only';
  end if;
  update public.tasks set status='in_progress' where id=t;
  update public.tasks set status='submitted_for_review' where id=t;
  if not exists(select 1 from public.tasks where id=t and status='submitted_for_review') then raise exception 'Owner submission failed'; end if;
  perform set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000003',true);
  if not exists(select 1 from public.notifications where href='/my-tasks?task='||t and title='Task ready for your review') then
    raise exception 'Reviewer did not receive a notification';
  end if;
  update public.tasks set status='approved' where id=t;
  perform set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000002',true);
  if not exists(select 1 from public.notifications where href='/my-tasks?task='||t and title='Task approved and ready to close') then
    raise exception 'Assignee did not receive the review decision';
  end if;
  if exists(select 1 from public.notifications where href='/my-tasks?task='||t and recipient_id<>auth.uid()) then
    raise exception 'Assignee can read another member inbox';
  end if;
  update public.tasks set status='completed' where id=t;
  if not exists(select 1 from public.tasks where id=t and status='completed') then raise exception 'Task completion failed'; end if;
  if not exists(select 1 from public.get_committee_delivery_summary(e) where committee_unit_id=finance
      and completed_task_count>0 and completed_milestone_count>0) then
    raise exception 'Subcommittee task and milestone completion should roll up to its main committee';
  end if;
  perform set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000004',true);
  if exists(select 1 from public.tasks where id=t) then raise exception 'Unrelated head can read task'; end if;
  if not exists(select 1 from public.notifications where href='/requests/'||r and title='New request for your committee') then
    raise exception 'Receiving committee did not receive a request notification';
  end if;
  update public.coordination_requests set status='accepted' where id=r;
  update public.coordination_requests set status='assigned' where id=r;
  update public.coordination_requests set status='in_progress' where id=r;
  update public.coordination_requests set status='submitted_for_acceptance' where id=r;
  begin
    update public.coordination_requests set status='completed' where id=r;
    raise exception 'Receiver should not close own request';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','64000000-0000-4000-8000-000000000001',true);
  if not exists(select 1 from public.notifications where href='/requests/'||r and title='Request ready for your confirmation') then
    raise exception 'Requester did not receive the confirmation notification';
  end if;
  update public.coordination_requests set status='completed' where id=r;
  if not exists(select 1 from public.coordination_requests where id=r and status='completed') then raise exception 'Request completion failed'; end if;
end $check$;
select pass('Committee assignment, milestone, review, risk and request workflows succeed with scoped permissions');
select * from finish();
rollback;
