begin;
drop trigger require_provisioned_auth_account_before_insert on auth.users;
create or replace function app_private.require_provisioned_auth_account()
returns trigger language plpgsql set search_path='' as $$
declare metadata jsonb;
begin
  if current_user='supabase_auth_admin' then
    select raw_app_meta_data into metadata from auth.users where id=new.id;
    if found and coalesce(metadata->'must_change_password','false'::jsonb)<>'true'::jsonb
      and coalesce(metadata->'exmo_provisioned','false'::jsonb)<>'true'::jsonb then
      raise exception 'EXMO accounts must be provisioned by an administrator' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
create constraint trigger require_provisioned_auth_account_after_insert
after insert on auth.users deferrable initially deferred
for each row execute function app_private.require_provisioned_auth_account();
commit;
