import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { toCsv } from "@/lib/csv.mjs";

function csvResponse(headers: string[], rows: Record<string, string | number | boolean | null | undefined>[], filename: string) {
  return new Response(`\uFEFF${toCsv(headers, rows)}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function unavailable() {
  return Response.json({ error: "Export data is unavailable. Check the migration status or your export permission." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const schemas: Record<string, { file: string; headers: string[] }> = {
    projects: { file: "exmo-projects.csv", headers: ["id", "event_edition_id", "name", "status", "priority", "starts_on", "due_on", "created_at"] },
    tasks: { file: "exmo-tasks.csv", headers: ["id", "event_edition_id", "organizational_unit_id", "title", "status", "priority", "progress", "due_on", "updated_at"] },
    meetings: { file: "exmo-meetings.csv", headers: ["id", "event_edition_id", "organizational_unit_id", "title", "meeting_type", "meeting_at", "meeting_timezone", "location", "summary"] },
    incidents: { file: "exmo-incidents.csv", headers: ["id", "event_edition_id", "organizational_unit_id", "incident_type", "severity", "status", "title", "occurred_at", "reported_at", "resolved_at"] },
    reports: { file: "exmo-weekly-reports.csv", headers: ["id", "event_edition_id", "organizational_unit_id", "period_start", "period_end", "status", "summary", "blockers", "priorities_next_week"] },
  };
  const schema = kind && Object.hasOwn(schemas, kind) ? schemas[kind] : undefined;
  if (!schema) return Response.json({ error: "Choose a supported export type." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  const supabase = await createClient();
  if (!supabase) return Response.json({ error: "Supabase is not configured." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in is required." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });

  const now = new Date().toISOString();
  const { data: memberships, error: membershipError } = await supabase.from("memberships")
    .select("event_edition_id,role_assignments(roles(permissions))").eq("user_id", user.id).eq("is_active", true)
    .lte("starts_at", now).or(`ends_at.is.null,ends_at.gt.${now}`);
  if (membershipError) return unavailable();
  const allowedEvents = [...new Set((memberships ?? []).filter((membership) =>
    asRows(membership.role_assignments).some((assignment) =>
      asRows(assignment.roles).some((role) => Array.isArray(role.permissions) && role.permissions.includes("exports.read")))
  ).map((membership) => membership.event_edition_id))];
  if (!allowedEvents.length) return Response.json({ error: "An event export role is required." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });

  let rows: Record<string, string | number | boolean | null | undefined>[];
  if (kind === "projects") {
    const result = await supabase.from("projects").select("id,event_edition_id,name,status,priority,starts_on,due_on,created_at").in("event_edition_id", allowedEvents).order("created_at", { ascending: false }).limit(2000);
    if (result.error) return unavailable();
    rows = (result.data ?? []) as unknown as Record<string, string | number | boolean | null | undefined>[];
  } else if (kind === "tasks") {
    const result = await supabase.from("tasks").select("id,event_edition_id,organizational_unit_id,title,status,priority,progress,due_on,updated_at").in("event_edition_id", allowedEvents).order("updated_at", { ascending: false }).limit(2000);
    if (result.error) return unavailable();
    rows = (result.data ?? []) as unknown as Record<string, string | number | boolean | null | undefined>[];
  } else if (kind === "meetings") {
    const result = await supabase.from("committee_meetings").select("id,event_edition_id,organizational_unit_id,title,meeting_type,meeting_at,meeting_timezone,location,summary").in("event_edition_id", allowedEvents).order("meeting_at", { ascending: false }).limit(2000);
    if (result.error) return unavailable();
    rows = (result.data ?? []) as unknown as Record<string, string | number | boolean | null | undefined>[];
  } else if (kind === "incidents") {
    const result = await supabase.from("operational_incidents").select("id,event_edition_id,organizational_unit_id,incident_type,severity,status,title,occurred_at,reported_at,resolved_at").in("event_edition_id", allowedEvents).order("reported_at", { ascending: false }).limit(2000);
    if (result.error) return unavailable();
    rows = (result.data ?? []) as unknown as Record<string, string | number | boolean | null | undefined>[];
  } else {
    const result = await supabase.from("weekly_reports").select("id,event_edition_id,organizational_unit_id,period_start,period_end,status,summary,blockers,priorities_next_week").in("event_edition_id", allowedEvents).order("period_end", { ascending: false }).limit(2000);
    if (result.error) return unavailable();
    rows = (result.data ?? []) as unknown as Record<string, string | number | boolean | null | undefined>[];
  }
  return csvResponse(schema.headers, rows, schema.file);
}
