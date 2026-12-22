-- Repair the temporary test Auth users created by an earlier version of
-- seed_hosted_test_users.sql. Supabase Auth expects unused token fields to be
-- empty strings, not NULL.
update auth.users
set confirmation_token = coalesce(confirmation_token, ''),
    recovery_token = coalesce(recovery_token, ''),
    email_change_token_new = coalesce(email_change_token_new, ''),
    email_change = coalesce(email_change, ''),
    email_change_token_current = coalesce(email_change_token_current, ''),
    phone_change = coalesce(phone_change, ''),
    phone_change_token = coalesce(phone_change_token, ''),
    reauthentication_token = coalesce(reauthentication_token, '')
where id in (
  '91000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000003'
);

select email,
       confirmation_token is null as confirmation_token_is_null,
       recovery_token is null as recovery_token_is_null,
       email_change_token_new is null as email_change_token_new_is_null,
       email_change is null as email_change_is_null,
       email_change_token_current is null as email_change_token_current_is_null,
       phone_change is null as phone_change_is_null,
       phone_change_token is null as phone_change_token_is_null,
       reauthentication_token is null as reauthentication_token_is_null
from auth.users
where id in (
  '91000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000002',
  '91000000-0000-4000-8000-000000000003'
)
order by email;
