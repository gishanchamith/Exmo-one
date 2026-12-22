begin;
-- Keep request decisions with the requesting and receiving managers respectively.
create or replace function app_private.guard_request_workflow_actor()
returns trigger language plpgsql set search_path = '' as $$
declare sender boolean; receiver boolean;
begin
  if (select auth.uid()) is null then return new; end if;
  if tg_op='INSERT' then
    if new.status not in ('draft','submitted') then
      raise exception 'A new request must start as submitted or draft' using errcode='23514';
    end if;
    return new;
  end if;
  if old.status=new.status then return new; end if;
  sender := app_private.has_unit_permission(old.requesting_unit_id,'requests.manage');
  receiver := app_private.has_unit_permission(old.receiving_unit_id,'requests.manage');
  if new.status in ('cancelled','escalated') and (sender or receiver) then return new; end if;
  if new.status in ('submitted','completed') or (old.status='submitted_for_acceptance' and new.status='clarification_required') then
    if sender then return new; end if;
  elsif receiver then return new;
  end if;
  raise exception 'This request action belongs to the other committee' using errcode='42501';
end;
$$;
revoke all on function app_private.guard_request_workflow_actor() from public,anon,authenticated;
create trigger guard_request_workflow_actor before insert or update on public.coordination_requests
for each row execute function app_private.guard_request_workflow_actor();

-- Committee and subcommittee leaders can coordinate within their assigned scope.
update public.roles
set permissions = permissions || '["requests.manage","requests.review","risks.manage"]'::jsonb
where name in ('Assistant Committee Head','Programme Assistant Head','Logistics Assistant Head','Subcommittee Lead','Assistant Subcommittee Lead');
notify pgrst,'reload schema';
commit;
