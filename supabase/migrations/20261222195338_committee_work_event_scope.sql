begin;
-- EXMO is represented by its event edition. Milestones belong to a responsible unit.
alter table public.milestones add column organizational_unit_id uuid;
update public.milestones m set organizational_unit_id = p.owner_unit_id
from public.projects p where p.id = m.project_id;
alter table public.milestones alter column organizational_unit_id set not null;
alter table public.milestones alter column project_id drop not null;
alter table public.milestones add constraint milestone_unit_event_fk
  foreign key (organizational_unit_id,event_edition_id) references public.organizational_units(id,event_edition_id);
create index milestones_unit_due_idx on public.milestones(organizational_unit_id,due_on);
drop policy "unit members read milestones" on public.milestones;
drop policy "project managers create milestones" on public.milestones;
drop policy "project managers update milestones" on public.milestones;
create policy "committee members read milestones" on public.milestones for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id) or app_private.has_unit_permission(organizational_unit_id,'projects.manage')
  or app_private.has_unit_permission(organizational_unit_id,'tasks.manage') or app_private.has_event_permission(event_edition_id,'tasks.read')
);
create policy "committee managers create milestones" on public.milestones for insert to authenticated with check (
  project_id is null and app_private.has_unit_permission(organizational_unit_id,'tasks.manage')
);
create policy "committee managers update milestones" on public.milestones for update to authenticated
using (app_private.has_unit_permission(organizational_unit_id,'tasks.manage'))
with check (app_private.has_unit_permission(organizational_unit_id,'tasks.manage'));

-- Allow managers to assign active members in their own descendant units.
create or replace function app_private.is_active_unit_member(target_unit uuid, target_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organizational_unit_id=target_unit and m.user_id=target_user
      and m.is_active and (m.ends_at is null or m.ends_at > now())
      and (app_private.is_unit_member(target_unit) or app_private.has_unit_permission(target_unit,'tasks.manage'))
  );
$$;
drop policy "unit members read tasks" on public.tasks;
create policy "unit members read tasks" on public.tasks for select to authenticated using (
  app_private.is_unit_member(organizational_unit_id)
  or app_private.has_unit_permission(organizational_unit_id,'tasks.manage')
  or app_private.has_event_permission(event_edition_id,'tasks.read')
);
drop policy "unit members update tasks" on public.tasks;
create policy "unit members update tasks" on public.tasks for update to authenticated
using (
  app_private.has_unit_permission(organizational_unit_id,'tasks.manage')
  or (app_private.is_unit_member(organizational_unit_id) and (owner_id=(select auth.uid()) or reviewer_id=(select auth.uid())))
) with check (
  (app_private.has_unit_permission(organizational_unit_id,'tasks.manage')
   or (app_private.is_unit_member(organizational_unit_id) and (owner_id=(select auth.uid()) or reviewer_id=(select auth.uid()))))
  and (owner_id is null or app_private.is_active_unit_member(organizational_unit_id,owner_id))
  and (reviewer_id is null or app_private.is_active_unit_member(organizational_unit_id,reviewer_id))
);
-- A member may advance their own task but only managers may change its assignment or definition.
create or replace function app_private.guard_task_update_actor()
returns trigger language plpgsql set search_path = '' as $$
begin
  if app_private.has_unit_permission(old.organizational_unit_id,'tasks.manage') then return new; end if;
  if old.owner_id=(select auth.uid())
    and (to_jsonb(new)-array['status','progress','completed_at','updated_at']) = (to_jsonb(old)-array['status','progress','completed_at','updated_at'])
    then return new; end if;
  if old.reviewer_id=(select auth.uid()) and old.status='submitted_for_review'
    and new.status in ('approved','changes_requested')
    and (to_jsonb(new)-array['status','updated_at']) = (to_jsonb(old)-array['status','updated_at'])
    then return new; end if;
  raise exception 'Only the assigned person, reviewer or unit manager can change this task' using errcode='42501';
end;
$$;
-- Parent committee managers need visibility of requests and risks they are responsible for.
create policy "unit managers read requests" on public.coordination_requests for select to authenticated using (
  app_private.has_unit_permission(requesting_unit_id,'requests.manage') or app_private.has_unit_permission(receiving_unit_id,'requests.manage')
);
create policy "unit managers read request comments" on public.request_comments for select to authenticated using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
create policy "unit managers read request history" on public.request_status_history for select to authenticated using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
create policy "unit managers read request approvals" on public.request_approvals for select to authenticated using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
create policy "unit managers comment on requests" on public.request_comments for insert to authenticated with check (
  author_id=(select auth.uid()) and exists(select 1 from public.coordination_requests r where r.id=request_id and (
    app_private.has_unit_permission(r.requesting_unit_id,'requests.manage') or app_private.has_unit_permission(r.receiving_unit_id,'requests.manage')
  ))
);
create policy "unit managers read risks" on public.risks_and_issues for select to authenticated using (
  app_private.has_unit_permission(organizational_unit_id,'risks.manage')
);
notify pgrst,'reload schema';
commit;
