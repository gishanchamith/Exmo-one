import { getEventPrepContext } from "@/app/event-prep/data";
import { PrepPage } from "@/app/event-prep/components";
import { addIncidentUpdate, updateIncident } from "@/app/live-ops/actions";

export const instant = false;

const allowedStatuses: Record<string, string[]> = {
  reported: ["acknowledged", "in_progress", "escalated", "resolved"],
  acknowledged: ["in_progress", "escalated", "resolved"],
  in_progress: ["escalated", "resolved"],
  escalated: ["acknowledged", "in_progress", "resolved"],
  resolved: ["in_progress", "closed"],
};

export default async function IncidentsPage() {
  const { supabase, eventIds, units, operationsUnitIds, user } = await getEventPrepContext();
  const empty = "00000000-0000-0000-0000-000000000000";
  const [incidentResult, updateResult, spaceResult, membershipResult] = await Promise.all([
    supabase.from("operational_incidents").select("id,event_edition_id,organizational_unit_id,venue_space_id,reported_by,owner_membership_id,incident_type,severity,status,title,description,response_notes,escalation_level,occurred_at,reported_at,resolved_at").in("event_edition_id", eventIds.length ? eventIds : [empty]).order("reported_at", { ascending: false }).limit(200),
    supabase.from("incident_updates").select("id,event_edition_id,incident_id,author_id,update_type,message,created_at").in("event_edition_id", eventIds.length ? eventIds : [empty]).order("created_at"),
    supabase.from("event_spaces").select("id,event_edition_id,name").in("event_edition_id", eventIds.length ? eventIds : [empty]),
    supabase.from("memberships").select("id,event_edition_id,organizational_unit_id,user_id,title,is_active").in("event_edition_id", eventIds.length ? eventIds : [empty]).eq("is_active", true).limit(500),
  ]);
  const incidents = incidentResult.data ?? [];
  const updates = updateResult.data ?? [];
  const spaces = spaceResult.data ?? [];
  const memberships = membershipResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const spaceNames = new Map(spaces.map((space) => [space.id, space.name]));
  const memberNames = new Map(memberships.map((membership) => [membership.id, `${membership.title || "Member"} · ${membership.user_id.slice(0, 8)}…`]));
  return <PrepPage title="Incident register" description="Log safety, medical, facility, security, technical, crowd, and schedule incidents. Keep actions and escalation history on the same record.">
    {incidentResult.error?.code === "42P01" && <MigrationNotice/>}
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Incidents ({incidents.length})</h2>{incidents.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">No incidents are visible.</p> : <div className="mt-3 divide-y divide-slate-100">{incidents.map((incident) => { const canManage = operationsUnitIds.includes(incident.organizational_unit_id); return <article key={incident.id} className="py-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{unitNames.get(incident.organizational_unit_id) ?? "Unit"} · {spaceNames.get(incident.venue_space_id ?? "") ?? "Location unknown"} · {incident.incident_type}</p><h3 className="mt-1 font-semibold">{incident.title}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${incident.severity === "critical" || incident.severity === "high" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>{incident.severity} · {incident.status.replaceAll("_", " ")}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{incident.description}</p><p className="mt-2 text-xs text-slate-500">Occurred {new Date(incident.occurred_at).toLocaleString()} · Reported {new Date(incident.reported_at).toLocaleString()} · Escalation {incident.escalation_level}/5</p>{incident.owner_membership_id && <p className="mt-1 text-xs text-slate-500">Owner: {memberNames.get(incident.owner_membership_id) ?? "Assigned member"}</p>}{incident.response_notes && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{incident.response_notes}</p>}
          {canManage && incident.status !== "closed" && <form action={updateIncident} className="mt-4 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2"><input type="hidden" name="id" value={incident.id}/><label className="text-xs font-medium">Status<select name="status" defaultValue={incident.status} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value={incident.status}>{incident.status.replaceAll("_", " ")} (current)</option>{(allowedStatuses[incident.status] ?? []).map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label><label className="text-xs font-medium">Severity<select name="severity" defaultValue={incident.severity} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">{["low", "moderate", "high", "critical"].map((value) => <option key={value}>{value}</option>)}</select></label><label className="text-xs font-medium">Owner<select name="ownerId" defaultValue={incident.owner_membership_id ?? ""} className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="">Unassigned</option>{memberships.filter((membership) => membership.event_edition_id === incident.event_edition_id).map((membership) => <option key={membership.id} value={membership.id}>{unitNames.get(membership.organizational_unit_id)} · {memberNames.get(membership.id)}</option>)}</select></label><label className="text-xs font-medium">Escalation level (0–5)<input name="escalationLevel" type="number" min={0} max={5} defaultValue={incident.escalation_level} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"/></label><label className="text-xs font-medium sm:col-span-2">Response notes<textarea name="response" defaultValue={incident.response_notes} maxLength={5000} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"/></label><button className="h-9 rounded-lg bg-[#0c3544] text-xs font-medium text-white sm:col-span-2">Save response</button></form>}
          <div className="mt-4 rounded-lg border border-slate-100 p-3"><h4 className="text-xs font-semibold">Incident timeline</h4>{updates.filter((update) => update.incident_id === incident.id).map((update) => <p key={update.id} className="mt-2 border-l-2 border-teal-200 pl-3 text-xs leading-5 text-slate-600"><span className="mr-2 font-semibold capitalize">{update.update_type}</span>{update.message}<span className="mt-0.5 block text-[10px] text-slate-400">{update.author_id === user.id ? "You" : "Operations update"} · {new Date(update.created_at).toLocaleString()}</span></p>)}<form action={addIncidentUpdate} className="mt-3 flex gap-2"><input type="hidden" name="id" value={incident.id}/><input name="message" required maxLength={5000} placeholder="Add a response update" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-xs"/><button className="rounded-lg border border-teal-800 px-3 text-xs font-medium text-teal-900">Add update</button></form></div>
        </article>; })}</div>}</section>
  </PrepPage>;
}

function MigrationNotice() { return <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Apply the Phase 4 migration in Supabase to enable incident workflow.</div>; }
