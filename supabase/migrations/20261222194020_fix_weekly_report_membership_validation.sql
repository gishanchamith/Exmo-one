-- Validate report authors and risk owners against their own event and unit.
create or replace function app_private.validate_phase2_unit_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_membership uuid;
begin
  case tg_table_name
    when 'weekly_reports' then target_membership := new.submitted_by_membership_id;
    when 'risks_and_issues' then target_membership := new.owner_membership_id;
    else return new;
  end case;

  if target_membership is null then return new; end if;

  if not exists (
    select 1 from public.memberships as member
    where member.id = target_membership
      and member.organizational_unit_id = new.organizational_unit_id
      and member.event_edition_id = new.event_edition_id
      and member.is_active
      and (member.ends_at is null or member.ends_at > now())
  ) then
    raise exception 'Assigned member must have an active membership in this organizational unit' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_phase2_unit_assignment() from public, anon, authenticated;
