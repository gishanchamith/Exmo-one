begin;

-- This authenticated check is called before server-side Auth Admin creation.
-- Unit permission inheritance is implemented by has_unit_permission, while an
-- executive-level members.manage role may manage every active unit in its event.
create or replace function public.can_manage_member_unit(target_unit uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizational_units unit
    where unit.id = target_unit
      and unit.is_active
      and (select auth.uid()) is not null
      and (
        app_private.has_unit_permission(unit.id, 'members.manage')
        or app_private.has_event_permission(unit.event_edition_id, 'members.manage')
      )
  );
$$;
revoke all on function public.can_manage_member_unit(uuid) from public, anon;
grant execute on function public.can_manage_member_unit(uuid) to authenticated;

commit;
