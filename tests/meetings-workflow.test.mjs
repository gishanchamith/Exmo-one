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

test("meeting reports provide scoped editing and roster attendance", () => {
  const detail = read("src/app/meetings/[id]/page.tsx");
  const actions = read("src/app/meetings/actions.ts");
  assert.match(detail, /scopeUnitIds\.has\(membership\.organizational_unit_id\)/);
  assert.match(detail, /get_member_directory/);
  assert.match(detail, /Report readiness/);
  assert.match(detail, /Save attendance roster/);
  assert.match(detail, /updateMeetingDetails/);
  assert.match(actions, /attendanceStatus:/);
  assert.match(actions, /upsert\(records, \{ onConflict: "meeting_id,membership_id" \}\)/);
  assert.match(actions, /redirect\(meetingPath\(meeting\.id\)\)/);
});

test("meeting RLS exposes descendant reports to unit leads and preserves sibling scope", () => {
  const migration = read("supabase/migrations/20261222155306_exmo_meeting_workflow_improvements.sql");
  const testSql = read("supabase/tests/phase12_meeting_scope_test.sql");
  for (const policy of [
    "unit members read committee meetings",
    "unit members read meeting discussion",
    "unit members read meeting attendance",
    "unit members read meeting actions",
    "unit members read meeting drive links",
  ]) {
    assert.ok(migration.includes(`drop policy if exists "${policy}"`), `${policy} is replaced safely`);
    assert.ok(migration.includes(`create policy "${policy}"`), `${policy} is recreated`);
  }
  assert.match(migration, /has_unit_permission\(meeting\.organizational_unit_id, 'meetings\.manage'\)/);
  assert.match(testSql, /committee head can read a descendant subcommittee meeting/);
  assert.match(testSql, /subcommittee member cannot read a different committee meeting/);
});

test("Supabase SQL test files install pgTAP and expose its schema", () => {
  const testDirectory = resolve(root, "supabase/tests");
  for (const filename of readdirSync(testDirectory).filter((name) => name.endsWith("_test.sql"))) {
    const sql = read(resolve(testDirectory, filename));
    assert.match(sql, /create extension if not exists pgtap with schema extensions;/i, `${filename} installs pgTAP`);
    assert.match(sql, /set local search_path = extensions, public;/i, `${filename} can resolve pgTAP functions`);
  }
});
