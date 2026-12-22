-- Phase 2: cross-unit coordination, operational risks, reports, and external budget references.
update public.roles set permissions = permissions || '["requests.manage","requests.review","reports.read","reports.review","reports.manage","risks.read","risks.manage","budget.read","budget.manage","departments.read"]'::jsonb
where name in ('Chairperson','Vice Chairperson');
update public.roles set permissions = permissions || '["requests.manage","requests.review","reports.submit","risks.manage","budget.read","departments.read"]'::jsonb
where name in ('Committee Head','Departmental Coordinator');
update public.roles set permissions = permissions || '["reports.review"]'::jsonb
where name in ('Committee Head','Departmental Coordinator');
update public.roles set permissions = permissions || '["requests.read","reports.submit","risks.create"]'::jsonb
where name in ('Assistant Committee Head','Subcommittee Lead','Departmental OC Head');
update public.roles set permissions = permissions || '["requests.read","risks.create"]'::jsonb
where name in ('Committee Member','Departmental OC Member');

create table public.coordination_requests (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  requesting_unit_id uuid not null,
  receiving_unit_id uuid not null,
  title text not null check (char_length(btrim(title)) between 3 and 180),
  details text not null check (char_length(details) between 5 and 8000),
  required_deliverable text not null default '' check (char_length(required_deliverable) <= 3000),
  requested_due_on date,
  agreed_due_on date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'submitted' check (status in ('draft','submitted','acknowledged','clarification_required','accepted','assigned','in_progress','submitted_for_acceptance','completed','rejected','cancelled','escalated')),
  requester_id uuid not null references public.profiles(id) on delete restrict,
  requesting_owner_membership_id uuid references public.memberships(id) on delete set null,
  receiving_owner_membership_id uuid references public.memberships(id) on delete set null,
  related_project_id uuid references public.projects(id) on delete set null,
  linked_task_id uuid references public.tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (requesting_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  foreign key (receiving_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  check (requesting_unit_id <> receiving_unit_id),
  check (agreed_due_on is null or requested_due_on is null or agreed_due_on >= requested_due_on)
);
create index coordination_requests_requesting_idx on public.coordination_requests (requesting_unit_id,status,created_at desc);
create index coordination_requests_receiving_idx on public.coordination_requests (receiving_unit_id,status,created_at desc);
create index coordination_requests_due_idx on public.coordination_requests (agreed_due_on) where status not in ('completed','rejected','cancelled');

create table public.request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.coordination_requests(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index request_comments_request_idx on public.request_comments (request_id,created_at);

create table public.request_status_history (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.coordination_requests(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  note text not null default '' check (char_length(note) <= 2000),
  changed_at timestamptz not null default now()
);
create index request_status_history_request_idx on public.request_status_history (request_id,changed_at);

create table public.request_approvals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.coordination_requests(id) on delete cascade,
  approver_membership_id uuid not null references public.memberships(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','rejected','changes_requested')),
  rationale text not null default '' check (char_length(rationale) <= 3000),
  decided_by uuid references public.profiles(id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (request_id,approver_membership_id),
  check ((status = 'pending') = (decided_at is null)),
  check ((status = 'pending') = (decided_by is null))
);
create index request_approvals_pending_idx on public.request_approvals (approver_membership_id,requested_at) where status='pending';

create table public.risks_and_issues (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  record_type text not null check (record_type in ('risk','issue')),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  description text not null check (char_length(description) between 5 and 8000),
  category text not null default 'operational' check (category in ('operational','schedule','people','safety','technical','resource','external','other')),
  probability smallint not null default 3 check (probability between 1 and 5),
  impact smallint not null default 3 check (impact between 1 and 5),
  risk_score smallint generated always as (probability * impact) stored,
  severity text not null default 'medium' check (severity in ('low','medium','high','critical')),
  status text not null default 'open' check (status in ('open','mitigating','accepted','resolved','closed')),
  visibility text not null default 'unit' check (visibility in ('unit','executive')),
  owner_membership_id uuid references public.memberships(id) on delete set null,
  mitigation_plan text not null default '' check (char_length(mitigation_plan) <= 5000),
  contingency_plan text not null default '' check (char_length(contingency_plan) <= 5000),
  due_on date,
  reported_by uuid not null references public.profiles(id) on delete restrict,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  check ((status in ('resolved','closed')) = (resolved_at is not null))
);
create index risks_issues_unit_status_idx on public.risks_and_issues (organizational_unit_id,status,severity);
create index risks_issues_event_open_idx on public.risks_and_issues (event_edition_id,risk_score desc) where status not in ('resolved','closed');

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft','submitted','reviewed')),
  summary text not null default '' check (char_length(summary) <= 10000),
  completed_this_week text not null default '' check (char_length(completed_this_week) <= 6000),
  blockers text not null default '' check (char_length(blockers) <= 6000),
  decisions_needed text not null default '' check (char_length(decisions_needed) <= 6000),
  priorities_next_week text not null default '' check (char_length(priorities_next_week) <= 6000),
  metric_snapshot jsonb,
  submitted_by_membership_id uuid not null references public.memberships(id) on delete restrict,
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  unique (organizational_unit_id,period_start,period_end),
  check (period_end >= period_start),
  check ((status='draft') = (submitted_at is null)),
  check ((status='reviewed') = (reviewed_at is not null)),
  check (status='draft' or metric_snapshot is not null)
);
create index weekly_reports_unit_period_idx on public.weekly_reports (organizational_unit_id,period_end desc);
create index weekly_reports_event_status_idx on public.weekly_reports (event_edition_id,status,period_end desc);

-- This adapter stores references and status only. Financial amounts and transactions stay in the budget system.
create table public.budget_system_references (
  id uuid primary key default gen_random_uuid(),
  event_edition_id uuid not null references public.event_editions(id) on delete cascade,
  organizational_unit_id uuid not null,
  coordination_request_id uuid references public.coordination_requests(id) on delete set null,
  external_reference text not null check (char_length(btrim(external_reference)) between 2 and 160),
  external_url text check (external_url is null or external_url ~* '^https://'),
  status text not null default 'pending' check (status in ('draft','submitted','pending','approved','rejected','in_progress','completed','cancelled','unknown')),
  status_note text not null default '' check (char_length(status_note) <= 2000),
  last_synced_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id) on delete cascade,
  unique (event_edition_id,external_reference)
);
create index budget_system_references_unit_idx on public.budget_system_references (organizational_unit_id,status,updated_at desc);

alter table public.coordination_requests enable row level security;
alter table public.request_comments enable row level security;
alter table public.request_status_history enable row level security;
alter table public.request_approvals enable row level security;
alter table public.risks_and_issues enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.budget_system_references enable row level security;

revoke all on table public.coordination_requests,public.request_comments,public.request_status_history,
  public.request_approvals,public.risks_and_issues,public.weekly_reports,public.budget_system_references
  from anon,authenticated;
grant select on public.coordination_requests,public.request_comments,public.request_status_history,
  public.request_approvals,public.risks_and_issues,public.weekly_reports,public.budget_system_references to authenticated;
grant insert,update on public.coordination_requests,public.risks_and_issues,public.weekly_reports,public.budget_system_references to authenticated;
grant insert on public.request_comments,public.request_status_history,public.request_approvals to authenticated;
grant update on public.request_approvals to authenticated;

create policy "request participants read requests" on public.coordination_requests for select to authenticated using (
  app_private.is_unit_member(requesting_unit_id) or app_private.is_unit_member(receiving_unit_id)
  or app_private.has_event_permission(event_edition_id,'requests.read')
  or app_private.has_event_permission(event_edition_id,'requests.manage')
);
create policy "unit leads submit requests" on public.coordination_requests for insert to authenticated with check (
  requester_id=(select auth.uid()) and
  (app_private.has_unit_permission(requesting_unit_id,'requests.manage') or app_private.has_event_permission(event_edition_id,'requests.manage'))
  and exists (select 1 from public.organizational_units receiving where receiving.id=coordination_requests.receiving_unit_id and receiving.event_edition_id=coordination_requests.event_edition_id)
);
create policy "requesting and receiving leads update requests" on public.coordination_requests for update to authenticated
  using (app_private.has_unit_permission(requesting_unit_id,'requests.manage') or app_private.has_unit_permission(receiving_unit_id,'requests.manage') or app_private.has_event_permission(event_edition_id,'requests.manage'))
  with check (app_private.has_unit_permission(requesting_unit_id,'requests.manage') or app_private.has_unit_permission(receiving_unit_id,'requests.manage') or app_private.has_event_permission(event_edition_id,'requests.manage'));

create policy "request participants read comments" on public.request_comments for select to authenticated using (exists (
  select 1 from public.coordination_requests request where request.id=request_id
    and (app_private.is_unit_member(request.requesting_unit_id) or app_private.is_unit_member(request.receiving_unit_id)
      or app_private.has_event_permission(request.event_edition_id,'requests.read') or app_private.has_event_permission(request.event_edition_id,'requests.manage'))
));
create policy "request participants add comments" on public.request_comments for insert to authenticated with check (
  author_id=(select auth.uid()) and exists (
    select 1 from public.coordination_requests request where request.id=request_id
      and (app_private.is_unit_member(request.requesting_unit_id) or app_private.is_unit_member(request.receiving_unit_id)
        or app_private.has_event_permission(request.event_edition_id,'requests.manage'))
  )
);
create policy "request participants read status history" on public.request_status_history for select to authenticated using (exists (
  select 1 from public.coordination_requests request where request.id=request_id
    and (app_private.is_unit_member(request.requesting_unit_id) or app_private.is_unit_member(request.receiving_unit_id)
      or app_private.has_event_permission(request.event_edition_id,'requests.read') or app_private.has_event_permission(request.event_edition_id,'requests.manage'))
));
create policy "request participants read approvals" on public.request_approvals for select to authenticated using (exists (
  select 1 from public.coordination_requests request where request.id=request_id
    and (app_private.is_unit_member(request.requesting_unit_id) or app_private.is_unit_member(request.receiving_unit_id)
      or app_private.has_event_permission(request.event_edition_id,'requests.read') or app_private.has_event_permission(request.event_edition_id,'requests.manage'))
));
create policy "request leads create approvals" on public.request_approvals for insert to authenticated with check (exists (
  select 1 from public.coordination_requests request join public.memberships approver on approver.id=approver_membership_id
    where request.id=request_id and (app_private.has_unit_permission(request.receiving_unit_id,'requests.review')
      or app_private.has_event_permission(request.event_edition_id,'requests.review'))
      and approver.event_edition_id=request.event_edition_id and approver.organizational_unit_id=request.receiving_unit_id
      and approver.is_active and (approver.ends_at is null or approver.ends_at > now())
));
create policy "assigned approvers decide" on public.request_approvals for update to authenticated using (
  exists (select 1 from public.memberships approver where approver.id=approver_membership_id and approver.user_id=(select auth.uid()) and approver.is_active and (approver.ends_at is null or approver.ends_at > now()))
  or exists (select 1 from public.coordination_requests request where request.id=request_id and app_private.has_event_permission(request.event_edition_id,'requests.review'))
) with check (
  exists (select 1 from public.memberships approver where approver.id=approver_membership_id and approver.user_id=(select auth.uid()) and approver.is_active and (approver.ends_at is null or approver.ends_at > now()))
  or exists (select 1 from public.coordination_requests request where request.id=request_id and app_private.has_event_permission(request.event_edition_id,'requests.review'))
);

create or replace function app_private.guard_request_approval_decision()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'pending' or new.status = 'pending'
     or new.request_id is distinct from old.request_id
     or new.approver_membership_id is distinct from old.approver_membership_id
     or new.decided_by is distinct from (select auth.uid())
     or new.decided_at is null then
    raise exception 'Pending approval must be decided once and retain its assigned approver' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_request_approval_decision() from public,anon,authenticated;
create trigger guard_request_approval_decision_before_update before update on public.request_approvals
  for each row execute function app_private.guard_request_approval_decision();

create policy "unit members read nonconfidential risks" on public.risks_and_issues for select to authenticated using (
  (visibility='unit' and app_private.is_unit_member(organizational_unit_id))
  or reported_by=(select auth.uid())
  or app_private.has_event_permission(event_edition_id,'risks.read')
  or app_private.has_event_permission(event_edition_id,'risks.manage')
);
create policy "unit leads report risks" on public.risks_and_issues for insert to authenticated with check (
  reported_by=(select auth.uid()) and (app_private.has_unit_permission(organizational_unit_id,'risks.manage')
    or app_private.has_unit_permission(organizational_unit_id,'risks.create')
    or app_private.has_event_permission(event_edition_id,'risks.manage'))
);
create policy "unit leads update risks" on public.risks_and_issues for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id,'risks.manage') or app_private.has_event_permission(event_edition_id,'risks.manage'))
  with check (app_private.has_unit_permission(organizational_unit_id,'risks.manage') or app_private.has_event_permission(event_edition_id,'risks.manage'));

create policy "unit members read weekly reports" on public.weekly_reports for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id)
  or app_private.has_event_permission(event_edition_id,'reports.read')
  or app_private.has_event_permission(event_edition_id,'reports.review')
);
create policy "unit leads create weekly reports" on public.weekly_reports for insert to authenticated with check (
  status='draft' and submitted_at is null and metric_snapshot is null
  and (app_private.has_unit_permission(organizational_unit_id,'reports.submit') or app_private.has_event_permission(event_edition_id,'reports.manage'))
  and exists (select 1 from public.memberships author where author.id=submitted_by_membership_id
    and author.user_id=(select auth.uid()) and author.organizational_unit_id=weekly_reports.organizational_unit_id and author.event_edition_id=weekly_reports.event_edition_id)
);
create policy "report authors edit drafts and executives review" on public.weekly_reports for update to authenticated using (
  (status='draft' and exists (select 1 from public.memberships author where author.id=submitted_by_membership_id and author.user_id=(select auth.uid())))
  or app_private.has_unit_permission(organizational_unit_id,'reports.review')
  or app_private.has_event_permission(event_edition_id,'reports.review')
) with check (
  (status in ('draft','submitted') and exists (select 1 from public.memberships author where author.id=submitted_by_membership_id and author.user_id=(select auth.uid())))
  or app_private.has_unit_permission(organizational_unit_id,'reports.review')
  or app_private.has_event_permission(event_edition_id,'reports.review')
);

create policy "unit members read budget references" on public.budget_system_references for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id)
  or app_private.has_event_permission(event_edition_id,'budget.read')
  or app_private.has_event_permission(event_edition_id,'budget.manage')
);
create policy "budget leads add references" on public.budget_system_references for insert to authenticated with check (
  created_by=(select auth.uid()) and (app_private.has_unit_permission(organizational_unit_id,'budget.manage')
    or app_private.has_event_permission(event_edition_id,'budget.manage'))
);
create policy "budget leads update references" on public.budget_system_references for update to authenticated
  using (app_private.has_unit_permission(organizational_unit_id,'budget.manage') or app_private.has_event_permission(event_edition_id,'budget.manage'))
  with check (app_private.has_unit_permission(organizational_unit_id,'budget.manage') or app_private.has_event_permission(event_edition_id,'budget.manage'));

create or replace function app_private.enforce_request_transition()
returns trigger language plpgsql set search_path = '' as $$
declare allowed boolean := false;
begin
  if old.status=new.status then return new; end if;
  if old.status='draft' and new.status in ('submitted','cancelled') then allowed:=true;
  elsif old.status='submitted' and new.status in ('acknowledged','clarification_required','accepted','rejected','cancelled','escalated') then allowed:=true;
  elsif old.status='acknowledged' and new.status in ('clarification_required','accepted','rejected','cancelled','escalated') then allowed:=true;
  elsif old.status='clarification_required' and new.status in ('submitted','accepted','rejected','cancelled','escalated') then allowed:=true;
  elsif old.status='accepted' and new.status in ('assigned','cancelled','escalated') then allowed:=true;
  elsif old.status='assigned' and new.status in ('in_progress','cancelled','escalated') then allowed:=true;
  elsif old.status='in_progress' and new.status in ('submitted_for_acceptance','cancelled','escalated') then allowed:=true;
  elsif old.status='submitted_for_acceptance' and new.status in ('completed','clarification_required','escalated') then allowed:=true;
  elsif old.status='escalated' and new.status in ('accepted','rejected','assigned','in_progress','cancelled') then allowed:=true;
  end if;
  if not allowed then raise exception 'Request status transition is not allowed' using errcode='23514'; end if;
  return new;
end;
$$;
revoke all on function app_private.enforce_request_transition() from public,anon,authenticated;
create trigger enforce_request_transition_before_update before update of status on public.coordination_requests
  for each row execute function app_private.enforce_request_transition();

create or replace function app_private.validate_coordination_request_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare request_owner_unit uuid; recipient_owner_unit uuid; project_event uuid; task_event uuid; task_unit uuid;
begin
  if new.requesting_owner_membership_id is not null then
    select organizational_unit_id into request_owner_unit from public.memberships
      where id=new.requesting_owner_membership_id and event_edition_id=new.event_edition_id and is_active
        and (ends_at is null or ends_at > now());
    if request_owner_unit is distinct from new.requesting_unit_id then
      raise exception 'Requesting owner must be an active member of the requesting unit' using errcode='23514';
    end if;
  end if;
  if new.receiving_owner_membership_id is not null then
    select organizational_unit_id into recipient_owner_unit from public.memberships
      where id=new.receiving_owner_membership_id and event_edition_id=new.event_edition_id and is_active
        and (ends_at is null or ends_at > now());
    if recipient_owner_unit is distinct from new.receiving_unit_id then
      raise exception 'Receiving owner must be an active member of the receiving unit' using errcode='23514';
    end if;
  end if;
  if new.related_project_id is not null then
    select event_edition_id into project_event from public.projects where id=new.related_project_id;
    if project_event is distinct from new.event_edition_id then
      raise exception 'Related project must belong to the request event' using errcode='23514';
    end if;
  end if;
  if new.linked_task_id is not null then
    select event_edition_id,organizational_unit_id into task_event,task_unit from public.tasks where id=new.linked_task_id;
    if task_event is distinct from new.event_edition_id or task_unit is distinct from new.receiving_unit_id then
      raise exception 'Linked task must belong to the receiving unit and request event' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_coordination_request_scope() from public,anon,authenticated;
create trigger validate_coordination_request_scope_before_write
  before insert or update on public.coordination_requests
  for each row execute function app_private.validate_coordination_request_scope();

create or replace function app_private.record_request_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='INSERT' then
    insert into public.request_status_history(request_id,from_status,to_status,actor_id,note)
      values(new.id,null,new.status,new.requester_id,'Request created');
  elsif old.status is distinct from new.status then
    insert into public.request_status_history(request_id,from_status,to_status,actor_id)
      values(new.id,old.status,new.status,(select auth.uid()));
  end if;
  return new;
end;
$$;
revoke all on function app_private.record_request_status_change() from public,anon,authenticated;
create trigger record_request_status_change_after_write after insert or update on public.coordination_requests
  for each row execute function app_private.record_request_status_change();

create or replace function app_private.guard_weekly_report_snapshot()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' and (
    new.event_edition_id is distinct from old.event_edition_id
    or new.organizational_unit_id is distinct from old.organizational_unit_id
    or new.period_start is distinct from old.period_start
    or new.period_end is distinct from old.period_end
    or new.summary is distinct from old.summary
    or new.completed_this_week is distinct from old.completed_this_week
    or new.blockers is distinct from old.blockers
    or new.decisions_needed is distinct from old.decisions_needed
    or new.priorities_next_week is distinct from old.priorities_next_week
    or new.submitted_by_membership_id is distinct from old.submitted_by_membership_id
  ) then
    raise exception 'Submitted report content is immutable' using errcode='23514';
  end if;
  if old.status <> 'draft' and new.metric_snapshot is distinct from old.metric_snapshot then
    raise exception 'Submitted report metric snapshots are immutable' using errcode='23514';
  end if;
  if old.status <> 'draft' and new.status='draft' then
    raise exception 'Submitted reports cannot be returned to draft' using errcode='23514';
  end if;
  if new.status='submitted' and new.metric_snapshot is null then
    raise exception 'A metric snapshot is required when submitting a report' using errcode='23514';
  end if;
  if old.status='submitted' and new.status not in ('submitted','reviewed') then
    raise exception 'Submitted reports can only be reviewed' using errcode='23514';
  end if;
  if old.status='reviewed' and new.status <> 'reviewed' then
    raise exception 'Reviewed reports are final' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_weekly_report_snapshot() from public,anon,authenticated;
create trigger guard_weekly_report_snapshot_before_update before update on public.weekly_reports
  for each row execute function app_private.guard_weekly_report_snapshot();

create or replace function app_private.validate_phase2_unit_assignment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_membership uuid; expected_unit uuid; expected_event uuid; assigned_unit uuid; assigned_event uuid; is_active boolean; membership_ends timestamptz;
begin
  if tg_table_name='risks_and_issues' then
    target_membership:=new.owner_membership_id;
    expected_unit:=new.organizational_unit_id;
    expected_event:=new.event_edition_id;
  elsif tg_table_name='weekly_reports' then
    target_membership:=new.submitted_by_membership_id;
    expected_unit:=new.organizational_unit_id;
    expected_event:=new.event_edition_id;
  else
    return new;
  end if;
  if target_membership is null then return new; end if;
  select organizational_unit_id,event_edition_id,is_active,ends_at
    into assigned_unit,assigned_event,is_active,membership_ends
    from public.memberships where id=target_membership;
  if assigned_unit is distinct from expected_unit or assigned_event is distinct from expected_event
     or not coalesce(is_active,false) or (membership_ends is not null and membership_ends<=now()) then
    raise exception 'Assigned member must have an active membership in this organizational unit' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_phase2_unit_assignment() from public,anon,authenticated;
create trigger validate_risk_owner_before_write before insert or update on public.risks_and_issues
  for each row execute function app_private.validate_phase2_unit_assignment();
create trigger validate_weekly_report_member_before_write before insert or update on public.weekly_reports
  for each row execute function app_private.validate_phase2_unit_assignment();

create or replace function app_private.guard_coordination_request_identity()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id
     or new.requesting_unit_id is distinct from old.requesting_unit_id
     or new.receiving_unit_id is distinct from old.receiving_unit_id
     or new.requester_id is distinct from old.requester_id
     or new.title is distinct from old.title
     or new.details is distinct from old.details
     or new.required_deliverable is distinct from old.required_deliverable
     or new.priority is distinct from old.priority
     or new.requested_due_on is distinct from old.requested_due_on then
    raise exception 'Request identity and submitted requirements are immutable' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_coordination_request_identity() from public,anon,authenticated;
create trigger guard_coordination_request_identity_before_update before update on public.coordination_requests
  for each row execute function app_private.guard_coordination_request_identity();

create or replace function app_private.validate_budget_reference_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
declare linked_event uuid; linked_requesting_unit uuid; linked_receiving_unit uuid;
begin
  if tg_op='UPDATE' and (
    new.event_edition_id is distinct from old.event_edition_id
    or new.organizational_unit_id is distinct from old.organizational_unit_id
    or new.coordination_request_id is distinct from old.coordination_request_id
    or new.external_reference is distinct from old.external_reference
    or new.external_url is distinct from old.external_url
    or new.created_by is distinct from old.created_by
  ) then
    raise exception 'Budget reference identity is immutable' using errcode='23514';
  end if;
  if new.coordination_request_id is not null then
    select event_edition_id,requesting_unit_id,receiving_unit_id
      into linked_event,linked_requesting_unit,linked_receiving_unit
      from public.coordination_requests where id=new.coordination_request_id;
    if linked_event is distinct from new.event_edition_id
       or new.organizational_unit_id not in (linked_requesting_unit,linked_receiving_unit) then
      raise exception 'Linked budget request must belong to the same event and unit' using errcode='23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_budget_reference_scope() from public,anon,authenticated;
create trigger validate_budget_reference_scope_before_write before insert or update on public.budget_system_references
  for each row execute function app_private.validate_budget_reference_scope();

create trigger audit_coordination_request_changes after insert or update or delete on public.coordination_requests
  for each row execute function app_private.audit_scoped_row_change('coordination_request');
create trigger audit_risks_issues_changes after insert or update or delete on public.risks_and_issues
  for each row execute function app_private.audit_scoped_row_change('risk_or_issue');
create trigger audit_weekly_report_changes after insert or update or delete on public.weekly_reports
  for each row execute function app_private.audit_scoped_row_change('weekly_report');
create trigger audit_budget_reference_changes after insert or update or delete on public.budget_system_references
  for each row execute function app_private.audit_scoped_row_change('budget_reference');
