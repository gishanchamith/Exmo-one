-- Link committee-owned Drive folders and meeting-owned Calendar events without
-- storing Google passwords or granting the app broad OAuth access.
alter table public.organizational_units
  add column if not exists drive_folder_url text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'organizational_units_drive_folder_url_check' and conrelid = 'public.organizational_units'::regclass) then
    alter table public.organizational_units
      add constraint organizational_units_drive_folder_url_check
      check (drive_folder_url is null or drive_folder_url ~* '^https://drive\.google\.com/');
  end if;
end $$;

alter table public.committee_meetings
  add column if not exists google_calendar_event_url text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'committee_meetings_calendar_url_check' and conrelid = 'public.committee_meetings'::regclass) then
    alter table public.committee_meetings
      add constraint committee_meetings_calendar_url_check
      check (google_calendar_event_url is null or google_calendar_event_url ~* '^https://calendar\.google\.com/');
  end if;
end $$;

-- Executive officers and faculty/department coordinators also own meeting
-- coordination, so they can attach the matching Workspace links.
update public.roles existing_role
set permissions = (
  select coalesce(jsonb_agg(permission order by permission), '[]'::jsonb)
  from (
    select distinct value as permission
    from jsonb_array_elements_text(existing_role.permissions || '["meetings.manage"]'::jsonb) as permission_values(value)
  ) unique_permissions
)
where existing_role.name in ('Executive Officer','Faculty Coordinator','Department Coordinator','Departmental Coordinator');

create or replace function public.save_unit_drive_folder_link(target_unit uuid, target_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_event uuid;
  cleaned_url text := nullif(btrim(coalesce(target_url, '')), '');
begin
  if (select auth.uid()) is null then
    raise exception 'Sign in is required' using errcode = '42501';
  end if;

  select unit.event_edition_id into target_event
  from public.organizational_units unit
  where unit.id = target_unit;

  if target_event is null then
    raise exception 'Organizational unit was not found' using errcode = 'P0002';
  end if;

  if not (
    app_private.has_unit_permission(target_unit, 'meetings.manage')
    or app_private.has_event_permission(target_event, 'meetings.manage')
  ) then
    raise exception 'Meeting management permission is required for this unit' using errcode = '42501';
  end if;

  if cleaned_url is not null and cleaned_url !~* '^https://drive\.google\.com/' then
    raise exception 'Use a Google Drive folder URL' using errcode = '22023';
  end if;

  update public.organizational_units
  set drive_folder_url = cleaned_url,
      updated_at = now()
  where id = target_unit;
end;
$$;

revoke all on function public.save_unit_drive_folder_link(uuid, text) from public, anon;
grant execute on function public.save_unit_drive_folder_link(uuid, text) to authenticated;
