import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("meeting history supports focused follow-up", () => {
  const list = read("src/app/meetings/meeting-list.tsx");
  assert.match(list, /Search title, unit, summary/);
  assert.match(list, /All meeting types/);
  assert.match(list, /Upcoming/);
  assert.match(list, /open_action_count/);
  assert.match(list, /No meetings match these filters/);
  assert.match(list, /Older reports/);
  assert.match(read("src/app/meetings/page.tsx"), /\.range\(\(page - 1\) \* pageSize, \(page \* pageSize\)\)/);
});

test("meeting reports provide scoped editing and creator/editor audit details without attendance", () => {
  const detail = read("src/app/meetings/[id]/page.tsx");
  const actions = read("src/app/meetings/actions.ts");
  assert.match(detail, /scopeUnitIds\.has\(membership\.organizational_unit_id\)/);
  assert.match(detail, /get_member_directory/);
  assert.match(detail, /Report readiness/);
  assert.match(detail, /updateMeetingDetails/);
  assert.match(detail, /Created by/);
  assert.match(detail, /Last edited by/);
  assert.doesNotMatch(detail, /meeting_attendance|Attendance sheet|attendance roster/i);
  assert.doesNotMatch(actions, /attendanceStatus|recordAttendance|meeting_attendance/i);
  assert.match(actions, /redirect\(meetingPath\(meeting\.id\)\)/);
});

test("meeting location and Calendar link stay optional while the summary is prominent", () => {
  const createPage = read("src/app/meetings/page.tsx");
  const createDialog = read("src/app/meetings/create-meeting-dialog.tsx");
  const detail = read("src/app/meetings/[id]/page.tsx");
  const summaryContent = read("src/app/meetings/meeting-summary-content.tsx");
  const summaryReader = read("src/app/meetings/meeting-summary-reader.tsx");
  const actions = read("src/app/meetings/actions.ts");
  const summaryPosition = detail.indexOf('aria-labelledby="meeting-summary-heading"');
  const readinessPosition = detail.indexOf("Report readiness");
  assert.match(createPage, /CreateMeetingDialog/);
  assert.match(createDialog, /Create meeting/);
  assert.match(createDialog, /Location or call link <span[^>]*>Optional<\/span>/);
  assert.match(createDialog, /Google Calendar event URL <span[^>]*>Optional<\/span>/);
  assert.match(createDialog, /rows=\{8\}/);
  assert.ok(summaryPosition >= 0 && summaryPosition < readinessPosition);
  assert.match(detail, /rows=\{14\}/);
  assert.match(detail, /max-w-7xl/);
  assert.match(detail, /MeetingSummaryContent/);
  assert.match(detail, /MeetingSummaryReader/);
  assert.match(detail, /Location or call link <span[^>]*>Optional<\/span>/);
  assert.match(detail, /Google Calendar event <span[^>]*>Optional<\/span>/);
  assert.match(summaryContent, /kind: "heading"/);
  assert.match(summaryContent, /text-xl/);
  assert.match(summaryContent, /list-decimal/);
  assert.match(summaryContent, /font-semibold text-slate-950/);
  assert.match(summaryReader, /Focus summary/);
  assert.match(summaryReader, /showModal\(\)/);
  assert.match(actions, /location: z\.string\(\)\.trim\(\)\.max\(240\)\.default\(""\)/);
  assert.match(actions, /calendarEventUrl: z\.string\(\)\.trim\(\)\.max\(2000\)\.default\(""\)/);
});

test("meeting RLS exposes every report to signed-in accounts and keeps attendance inaccessible", () => {
  const migration = read("supabase/migrations/20261222200000_meeting_visibility_and_audit.sql");
  const testSql = read("supabase/tests/phase12_meeting_scope_test.sql");
  for (const policy of [
    "all signed-in users read committee meetings",
    "all signed-in users read meeting discussion",
    "all signed-in users read meeting actions",
    "all signed-in users read meeting drive links",
  ]) {
    assert.ok(migration.includes(`create policy "${policy}"`), `${policy} is recreated`);
  }
  assert.match(migration, /for select to authenticated using \(\(select auth\.uid\(\)\) is not null\)/);
  assert.match(migration, /revoke all on table public\.meeting_attendance from public, anon, authenticated/);
  assert.match(migration, /get_committee_meeting_audit/);
  assert.match(migration, /new\.updated_by := \(select auth\.uid\(\)\)/);
  assert.match(testSql, /committee head can read a descendant subcommittee meeting/);
  assert.match(testSql, /subcommittee member can read a different committee meeting/);
  assert.match(testSql, /signed-in account without committee membership can read a meeting/);
  const accessTest = read("supabase/tests/phase15_meeting_visibility_audit_test.sql");
  assert.match(accessTest, /attendance records are no longer available/);
  assert.match(accessTest, /committee head can read the Executive Committee meeting/);
  assert.match(accessTest, /assistant committee head can read Executive Committee meeting details/);
});

test("Supabase SQL test files install pgTAP and expose its schema", () => {
  const testDirectory = resolve(root, "supabase/tests");
  for (const filename of readdirSync(testDirectory).filter((name) => name.endsWith("_test.sql"))) {
    const sql = read(resolve(testDirectory, filename));
    assert.match(sql, /create extension if not exists pgtap with schema extensions;/i, `${filename} installs pgTAP`);
    assert.match(sql, /set local search_path = extensions, public;/i, `${filename} can resolve pgTAP functions`);
  }
});
