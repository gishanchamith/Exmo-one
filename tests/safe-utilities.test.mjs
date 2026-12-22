import test from "node:test";
import assert from "node:assert/strict";
import { csvCell, sanitizeSearchQuery, toCsv } from "../src/lib/csv.mjs";

test("CSV quotes delimiters, quotes, and line breaks", () => {
  assert.equal(csvCell('Hall, "A"\nNorth'), '"Hall, ""A""\nNorth"');
});

test("CSV neutralizes spreadsheet formulas from text fields", () => {
  assert.equal(csvCell("=HYPERLINK(\"https://example.test\")"), '"\'=HYPERLINK(""https://example.test"")"');
  assert.equal(csvCell(-12), '"-12"');
});

test("CSV emits stable headers and empty cells for missing values", () => {
  assert.equal(toCsv(["title", "status", "note"], [{ title: "Power check", status: "open" }]), '"title","status","note"\r\n"Power check","open",""');
});

test("search terms remove PostgREST wildcard and filter syntax", () => {
  assert.equal(sanitizeSearchQuery("  hall%_north,or(id.eq.1)  "), "hall north or id eq 1");
});

test("search terms retain Unicode and stop at 100 characters", () => {
  assert.equal(sanitizeSearchQuery("  නව වසර 2027  "), "නව වසර 2027");
  assert.equal(sanitizeSearchQuery("x".repeat(130)).length, 100);
});
