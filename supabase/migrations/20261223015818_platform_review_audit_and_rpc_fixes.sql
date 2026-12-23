begin;

-- Closeout reports use the event ID as their primary key.
create or replace function app_private.audit_scoped_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare old_data jsonb; new_data jsonb; row_id text; event_id uuid;
begin
  if tg_op='DELETE' then old_data:=to_jsonb(old);
  else
    new_data:=to_jsonb(new);
    if tg_op='UPDATE' then old_data:=to_jsonb(old); end if;
  end if;
  if tg_op='UPDATE' and old_data is not distinct from new_data then return new; end if;
  row_id:=coalesce(new_data->>'id',old_data->>'id',new_data->>'membership_id',old_data->>'membership_id');
  event_id:=coalesce((new_data->>'event_edition_id')::uuid,(old_data->>'event_edition_id')::uuid);
  if tg_table_name='post_event_reports' then
    row_id:=event_id::text;
  elsif tg_table_name='role_assignments' then
    row_id:=coalesce(new_data->>'membership_id',old_data->>'membership_id')||':'||coalesce(new_data->>'role_id',old_data->>'role_id');
    select m.event_edition_id into event_id from public.memberships m
      where m.id=coalesce((new_data->>'membership_id')::uuid,(old_data->>'membership_id')::uuid);
  end if;
  insert into public.audit_logs(event_edition_id,actor_id,entity_type,entity_id,action,previous_state,new_state)
  values(event_id,(select auth.uid()),tg_argv[0],row_id,lower(tg_op),old_data,new_data);
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

-- Keep checked privileged implementations in the private schema, preserving
-- existing API names and all permission checks through invoker wrappers.
alter function public.archive_event(uuid) set schema app_private;
alter function public.save_unit_drive_folder_link(uuid,text) set schema app_private;
alter function public.get_committee_meeting_audit(uuid[]) set schema app_private;
create function public.archive_event(target_event uuid)
returns void language sql security invoker set search_path='' as $$
  select app_private.archive_event(target_event);
$$;
create function public.save_unit_drive_folder_link(target_unit uuid,target_url text)
returns void language sql security invoker set search_path='' as $$
  select app_private.save_unit_drive_folder_link(target_unit,target_url);
$$;
create function public.get_committee_meeting_audit(meeting_ids uuid[])
returns table(meeting_id uuid,organizational_unit_id uuid,unit_name text,unit_type text,created_by uuid,created_by_name text,
  updated_by uuid,updated_by_name text,created_at timestamptz,updated_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select * from app_private.get_committee_meeting_audit(meeting_ids);
$$;
revoke all on function public.archive_event(uuid), public.save_unit_drive_folder_link(uuid,text), public.get_committee_meeting_audit(uuid[]) from public,anon;
grant execute on function public.archive_event(uuid), public.save_unit_drive_folder_link(uuid,text), public.get_committee_meeting_audit(uuid[]) to authenticated;

-- Merge equivalent permissive policies by OR-ing their predicates. This
-- retains all existing permissions while avoiding redundant policy work.
alter policy "request participants read requests" on public.coordination_requests using (
  app_private.is_unit_member(requesting_unit_id) or app_private.is_unit_member(receiving_unit_id)
  or app_private.has_event_permission(event_edition_id,'requests.read')
  or app_private.has_event_permission(event_edition_id,'requests.manage')
  or app_private.has_unit_permission(requesting_unit_id,'requests.manage')
  or app_private.has_unit_permission(receiving_unit_id,'requests.manage')
);
drop policy "unit managers read requests" on public.coordination_requests;

alter policy "request participants read comments" on public.request_comments using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
drop policy "unit managers read request comments" on public.request_comments;
alter policy "request participants read status history" on public.request_status_history using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
drop policy "unit managers read request history" on public.request_status_history;
alter policy "request participants read approvals" on public.request_approvals using (
  exists(select 1 from public.coordination_requests r where r.id=request_id)
);
drop policy "unit managers read request approvals" on public.request_approvals;
alter policy "request participants add comments" on public.request_comments with check (
  author_id=(select auth.uid()) and exists(select 1 from public.coordination_requests r where r.id=request_id and (
    app_private.is_unit_member(r.requesting_unit_id) or app_private.is_unit_member(r.receiving_unit_id)
    or app_private.has_event_permission(r.event_edition_id,'requests.manage')
    or app_private.has_unit_permission(r.requesting_unit_id,'requests.manage')
    or app_private.has_unit_permission(r.receiving_unit_id,'requests.manage')
  ))
);
drop policy "unit managers comment on requests" on public.request_comments;
alter policy "unit members read nonconfidential risks" on public.risks_and_issues using (
  (visibility='unit' and app_private.is_unit_member(organizational_unit_id))
  or reported_by=(select auth.uid())
  or app_private.has_event_permission(event_edition_id,'risks.read')
  or app_private.has_event_permission(event_edition_id,'risks.manage')
  or app_private.has_unit_permission(organizational_unit_id,'risks.manage')
);
drop policy "unit managers read risks" on public.risks_and_issues;

notify pgrst,'reload schema';
commit;
