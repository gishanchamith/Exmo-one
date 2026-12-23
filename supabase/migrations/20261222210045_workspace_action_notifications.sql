begin;

-- An inbox recipient may change read state only.
revoke update on public.notifications from authenticated;
grant update(read_at) on public.notifications to authenticated;
create index notifications_unread_recipient_idx
  on public.notifications(recipient_id,created_at desc,id desc) where read_at is null;

create or replace function app_private.notify_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare destination text := '/my-tasks?task='||new.id;
begin
  if (tg_op='INSERT' or old.owner_id is distinct from new.owner_id)
    and new.owner_id is not null then
    insert into public.notifications(event_edition_id,recipient_id,title,body,href)
    values(new.event_edition_id,new.owner_id,'Task assigned to you',new.title,destination);
  end if;
  if tg_op='UPDATE' and old.status is distinct from new.status then
    if new.status='submitted_for_review' and new.reviewer_id is not null then
      insert into public.notifications(event_edition_id,recipient_id,title,body,href)
      values(new.event_edition_id,new.reviewer_id,'Task ready for your review',new.title,destination);
    elsif new.status in ('approved','changes_requested') and new.owner_id is not null then
      insert into public.notifications(event_edition_id,recipient_id,title,body,href)
      values(new.event_edition_id,new.owner_id,
        case when new.status='approved' then 'Task approved and ready to close' else 'Changes requested on your task' end,
        new.title,destination);
    end if;
  end if;
  return new;
end;
$$;

create function app_private.notify_coordination_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid());
begin
  if new.status='submitted' and (tg_op='INSERT' or old.status is distinct from new.status) then
    -- Notify the closest receiving unit that has active request managers.
    with recursive ancestors(id,parent_id,depth,path) as (
      select u.id,u.parent_id,0,array[u.id] from public.organizational_units u
      where u.id=new.receiving_unit_id and u.event_edition_id=new.event_edition_id and u.is_active
      union all
      select u.id,u.parent_id,a.depth+1,a.path||u.id from ancestors a
      join public.organizational_units u on u.id=a.parent_id
      where u.is_active and u.event_edition_id=new.event_edition_id and not u.id=any(a.path)
    ), managers as (
      select distinct m.user_id,a.depth from ancestors a
      join public.memberships m on m.organizational_unit_id=a.id and m.event_edition_id=new.event_edition_id
      join public.role_assignments ra on ra.membership_id=m.id
      join public.roles r on r.id=ra.role_id and r.event_edition_id=m.event_edition_id
      where m.is_active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())
        and r.permissions ? 'requests.manage'
    )
    insert into public.notifications(event_edition_id,recipient_id,title,body,href)
      select new.event_edition_id,m.user_id,'New request for your committee',new.title,'/requests/'||new.id
      from managers m where m.depth=(select min(depth) from managers) and m.user_id is distinct from actor;
  elsif tg_op='UPDATE' and old.status is distinct from new.status and new.requester_id is distinct from actor then
    insert into public.notifications(event_edition_id,recipient_id,title,body,href)
    values(new.event_edition_id,new.requester_id,
      case new.status
        when 'submitted_for_acceptance' then 'Request ready for your confirmation'
        when 'clarification_required' then 'Your request needs clarification'
        else 'Request update: '||replace(new.status,'_',' ')
      end,new.title,'/requests/'||new.id);
  end if;
  return new;
end;
$$;
revoke all on function app_private.notify_coordination_request() from public,anon,authenticated;
create trigger notify_coordination_request_after_write
  after insert or update of status on public.coordination_requests
  for each row execute function app_private.notify_coordination_request();

create function app_private.notify_request_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications(event_edition_id,recipient_id,title,body,href)
  select r.event_edition_id,m.user_id,'Request approval assigned to you',r.title,'/requests/'||r.id
  from public.coordination_requests r
  join public.memberships m on m.id=new.approver_membership_id and m.event_edition_id=r.event_edition_id
  where r.id=new.request_id and new.status='pending';
  return new;
end;
$$;
revoke all on function app_private.notify_request_approval() from public,anon,authenticated;
create trigger notify_request_approval_after_insert
  after insert on public.request_approvals
  for each row execute function app_private.notify_request_approval();

commit;
