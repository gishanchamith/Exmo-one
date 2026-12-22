import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("weekly reports open in a spacious, summary-first reader", () => {
  const list = read("src/app/reports/page.tsx");
  const detail = read("src/app/reports/[id]/page.tsx");
  const dialog = read("src/app/reports/create-weekly-report-dialog.tsx");
  assert.match(list, /createUnits\.length > 0 && <CreateWeeklyReportDialog units=\{createUnits\}/);
  assert.doesNotMatch(list, /<form\b/);
  assert.match(dialog, /showModal\(\)/);
  assert.match(dialog, /<dialog[\s\S]*<form onSubmit=\{saveDraft\}/);
  assert.match(dialog, /await createWeeklyReport\(data\)/);
  assert.match(dialog, /role="alert"/);
  assert.match(dialog, /Executive summary\s*<textarea[^>]*rows=\{8\}/);
  assert.match(list, /Read full report/);
  assert.match(detail, /aria-labelledby="weekly-report-summary-heading"/);
  assert.match(detail, /MeetingSummaryContent/);
  assert.match(detail, /MeetingSummaryReader/);
  assert.match(detail, /min-h-\[50vh\]/);
  assert.match(detail, /Use blank lines for paragraphs, ## for headings/);
});

test("weekly report access is restricted to a committee branch and global leaders", () => {
  const migration = read("supabase/migrations/20261223120000_weekly_reports_scope_and_summary.sql");
  const policyTest = read("supabase/tests/phase17_weekly_report_visibility_test.sql");
  assert.match(migration, /create or replace function app_private\.is_weekly_report_branch_member/);
  assert.match(migration, /app_private\.has_event_permission\(event_edition_id, 'reports\.read_all'\)/);
  assert.match(migration, /app_private\.is_weekly_report_branch_member\(event_edition_id, organizational_unit_id\)/);
  assert.match(migration, /'Committee Head', 'Assistant Committee Head'/);
  assert.match(migration, /'Chairperson', 'Vice Chairperson', 'Executive Officer'/);
  assert.match(migration, /parent\.root_type <> 'executive'/);
  assert.match(policyTest, /programme subcommittee member can read the parent committee report/);
  assert.match(policyTest, /publicity committee member cannot read the programme report/);
  assert.match(policyTest, /programme members cannot read an executive-only report/);
  assert.match(policyTest, /assistant committee head can view reports across committees/);
  assert.match(policyTest, /committee head can view reports across committees/);
});

test("cross-committee read access does not grant cross-committee review access", () => {
  const migration = read("supabase/migrations/20261223120000_weekly_reports_scope_and_summary.sql");
  const policyTest = read("supabase/tests/phase17_weekly_report_visibility_test.sql");
  assert.match(migration, /'reports\.review_all'/);
  assert.match(migration, /app_private\.has_unit_permission\(organizational_unit_id, 'reports\.review'\)/);
  assert.match(policyTest, /committee head view access does not permit reviewing another committee report/);
});
