begin;

-- Retire the EXMO One adapter for the separate budget system. Keep historical
-- reference rows in Postgres, but remove application access and permissions.
drop policy if exists "unit members read budget references" on public.budget_system_references;
drop policy if exists "budget leads add references" on public.budget_system_references;
drop policy if exists "budget leads update references" on public.budget_system_references;
drop trigger if exists validate_budget_reference_scope_before_write on public.budget_system_references;
drop trigger if exists audit_budget_reference_changes on public.budget_system_references;
revoke all on table public.budget_system_references from public, anon, authenticated;

update public.roles
set permissions = permissions - 'budget.read' - 'budget.manage'
where permissions ? 'budget.read' or permissions ? 'budget.manage';

notify pgrst, 'reload schema';

commit;
