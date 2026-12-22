-- Remove only the three temporary Auth accounts created by seed_hosted_test_users.sql.
-- Run after hosted verification. The transaction rolls back if app records still
-- reference these test profiles, so clean those known test records first.
begin;

do $$
begin
  if exists (
    select 1 from auth.users
    where id in (
      '91000000-0000-4000-8000-000000000001',
      '91000000-0000-4000-8000-000000000002',
      '91000000-0000-4000-8000-000000000003'
    )
      and email not in ('chair@exmo.test','head@exmo.test','member@exmo.test')
  ) then
    raise exception 'A test account id has a different email; no records were removed';
  end if;
end;
$$;

delete from auth.users
where (id,email) in (
  ('91000000-0000-4000-8000-000000000001','chair@exmo.test'),
  ('91000000-0000-4000-8000-000000000002','head@exmo.test'),
  ('91000000-0000-4000-8000-000000000003','member@exmo.test')
)
returning email;

commit;
