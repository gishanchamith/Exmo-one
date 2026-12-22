import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const workspace = resolve(import.meta.dirname, "..");
const navigation = readFileSync(resolve(workspace, "src/components/workspace-navigation-data.ts"), "utf8");

test("every HR and committee sidebar item has an implemented route", () => {
  const requiredRoutes = [
    ["Dashboard", "src/app/page.tsx"],
    ["My Tasks", "src/app/my-tasks/page.tsx"],
    ["Meetings", "src/app/meetings/page.tsx"],
    ["Notifications", "src/app/notifications/page.tsx"],
    ["Organization", "src/app/organization/page.tsx"],
    ["Members", "src/app/members/page.tsx"],
    ["Volunteer Pool", "src/app/volunteers/page.tsx"],
    ["Committee Progress", "src/app/departments/page.tsx"],
    ["EXMO Overview", "src/app/projects/page.tsx"],
    ["Tasks", "src/app/tasks/page.tsx"],
    ["Milestones", "src/app/milestones/page.tsx"],
    ["Requests & Approvals", "src/app/requests/page.tsx"],
    ["Risks & Issues", "src/app/risks/page.tsx"],
    ["Weekly Reports", "src/app/reports/page.tsx"],
  ];

  for (const [label, page] of requiredRoutes) {
    assert.ok(navigation.includes(`"${label}"`), `${label} should appear in navigation data`);
    assert.ok(existsSync(resolve(workspace, page)), `${label} should have an app route`);
  }
});

test("external budget references are removed from app routes and actions", () => {
  const actions = readFileSync(resolve(workspace, "src/app/coordination/actions.ts"), "utf8");
  const readme = readFileSync(resolve(workspace, "README.md"), "utf8");
  const migration = readFileSync(resolve(workspace, "supabase/migrations/20261223000100_remove_budget_reference_feature.sql"), "utf8");
  assert.doesNotMatch(navigation, /Budget References|\/budget/);
  assert.doesNotMatch(actions, /BudgetReference|budget_system_references|\/budget/);
  assert.doesNotMatch(readme, /external budget system|budget references/i);
  assert.ok(!existsSync(resolve(workspace, "src/app/budget/page.tsx")), "the budget reference page route is removed");
  assert.match(migration, /revoke all on table public\.budget_system_references from public, anon, authenticated/);
  assert.match(migration, /permissions = permissions - 'budget\.read' - 'budget\.manage'/);
});

test("members are served through the scoped directory RPC", () => {
  const migration = readFileSync(resolve(workspace, "supabase/migrations/20261222090000_member_directory.sql"), "utf8");
  assert.match(migration, /create or replace function public\.get_member_directory/);
  assert.match(migration, /create or replace function app_private\.get_member_directory/);
  assert.match(migration, /create or replace function public\.get_member_directory[\s\S]*?security invoker/);
  assert.match(migration, /app_private\.is_unit_member\(member\.organizational_unit_id\)/);
  const returnedColumns = migration.match(/returns table \(([\s\S]*?)\)/)?.[1] ?? "";
  assert.doesNotMatch(returnedColumns, /contact_email|phone|avatar_url/);
  assert.match(migration, /create or replace function public\.get_committee_volunteer_summary/);
  assert.match(migration, /create or replace function app_private\.get_committee_volunteer_summary/);
  assert.match(migration, /create or replace function public\.get_committee_volunteer_summary[\s\S]*?security invoker/);
  assert.match(migration, /create or replace function app_private\.add_member_by_email/);
  assert.match(migration, /create or replace function public\.add_member_by_email[\s\S]*?security invoker/);
  assert.match(migration, /with recursive authorized_events as/);
  assert.match(migration, /assigned\.status = 'active'[\s\S]*?assigned\.starts_on <= current_date/);
  assert.match(migration, /notify pgrst, 'reload schema'/);
});

test("committee progress is exposed through an invoker-only API wrapper", () => {
  const migration = readFileSync(resolve(workspace, "supabase/migrations/20261222071350_hr_first_committee_progress.sql"), "utf8");
  assert.match(migration, /create or replace function app_private\.get_committee_progress_summary/);
  assert.match(migration, /create or replace function public\.get_committee_progress_summary[\s\S]*?security invoker/);
  assert.match(migration, /not child\.id = any\(tree\.path\)/);
});

test("meeting form uses the selected date's local timezone offset", () => {
  const timezoneFields = readFileSync(resolve(workspace, "src/app/meetings/browser-timezone-fields.tsx"), "utf8");
  assert.match(timezoneFields, /new Date\(localDateTime\.value\)\.getTimezoneOffset\(\)/);
  assert.match(timezoneFields, /addEventListener\("submit"/);
});

test("Phase 5 can be rerun after a partial SQL editor execution", () => {
  const migration = readFileSync(resolve(workspace, "supabase/migrations/20261222064510_phase5_closeout_search_archive.sql"), "utf8");
  assert.match(migration, /add column if not exists archived_at/);
  assert.match(migration, /create table if not exists public\.post_event_reports/);
  for (const policy of [
    "event members read post event reports",
    "event leads prepare closeout reports",
    "event leads update closeout reports",
    "unit members and event leads read lessons",
    "unit leads record event lessons",
    "unit leads update event lessons",
  ]) {
    assert.ok(migration.includes(`drop policy if exists "${policy}"`), `${policy} should be replaced on rerun`);
  }
  assert.match(migration, /if not exists \([\s\S]*?trigger_row\.tgname = 'reject_archived_event_write'/);
});
