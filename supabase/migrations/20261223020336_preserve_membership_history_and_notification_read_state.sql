begin;

-- Memberships are retained as an HR history. End a membership rather than
-- deleting it (which would also delete protected role assignments).
revoke delete on table public.memberships from public,anon,authenticated;
drop policy if exists "unit managers remove memberships" on public.memberships;

-- Reading an old notification is an inbox action, even after its event is
-- archived. All other notification mutations still obey archive protection.
drop trigger if exists reject_archived_event_write on public.notifications;
create trigger reject_archived_event_write
before insert or delete or update of id,event_edition_id,recipient_id,title,body,href,created_at
on public.notifications for each row execute function app_private.reject_archived_event_mutation();

alter policy "event members read active emergency contacts" on public.emergency_contacts using (
  (is_active and app_private.is_event_member(event_edition_id))
  or app_private.has_unit_permission(organizational_unit_id,'operations.manage')
  or app_private.has_event_permission(event_edition_id,'operations.manage')
);
drop policy "operations managers read emergency contacts" on public.emergency_contacts;

commit;
