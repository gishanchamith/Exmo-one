-- Keep membership lifecycle changes scoped to managers. Restrict role removal
-- to roles the caller could assign, or to event-level role managers.
begin;

create or replace function app_private.prevent_membership_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.event_edition_id is distinct from old.event_edition_id
     or new.organizational_unit_id is distinct from old.organizational_unit_id
     or new.user_id is distinct from old.user_id then
    raise exception using errcode = '42501',
      message = 'A membership cannot be moved to another person, event, or unit. End it and create a new membership instead.';
  end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_membership_identity_change() from public, anon, authenticated;
drop trigger if exists prevent_membership_identity_change on public.memberships;
create trigger prevent_membership_identity_change
  before update of event_edition_id, organizational_unit_id, user_id on public.memberships
  for each row execute function app_private.prevent_membership_identity_change();

drop policy if exists "unit managers remove role assignments" on public.role_assignments;
drop policy if exists "authorized leaders remove matching roles" on public.role_assignments;
create policy "authorized leaders remove matching roles" on public.role_assignments
  for delete to authenticated using (
    exists (
      select 1
      from public.memberships member
      join public.roles role
        on role.id = public.role_assignments.role_id
        and role.event_edition_id = member.event_edition_id
      where member.id = public.role_assignments.membership_id
        and app_private.role_matches_unit(member.organizational_unit_id, role.id)
        and (
          app_private.can_assign_role(member.id, role.id)
          or app_private.has_event_permission(member.event_edition_id, 'roles.manage')
        )
    )
  );

commit;
