begin;

-- EXMO accounts are created by the authenticated membership provisioning action.
-- Supabase's public signup API cannot write app_metadata. Administrative SQL
-- fixtures and recovery remain available to the database owner.
create function app_private.require_provisioned_auth_account()
returns trigger language plpgsql set search_path='' as $$
begin
  if current_user='supabase_auth_admin'
     and coalesce(new.raw_app_meta_data->'must_change_password','false'::jsonb)<>'true'::jsonb
     and coalesce(new.raw_app_meta_data->'exmo_provisioned','false'::jsonb)<>'true'::jsonb then
    raise exception 'EXMO accounts must be provisioned by an administrator' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.require_provisioned_auth_account() from public,anon,authenticated;
create trigger require_provisioned_auth_account_before_insert
  before insert on auth.users for each row execute function app_private.require_provisioned_auth_account();

commit;
