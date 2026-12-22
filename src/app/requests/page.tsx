import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftRight, ClipboardList } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { createCoordinationRequest } from "@/app/coordination/actions";

export const instant = false;

export default async function RequestsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships } = await supabase.from("memberships")
    .select("id,event_edition_id,organizational_unit_id,is_active,role_assignments(roles(permissions))")
    .eq("user_id", user.id).eq("is_active", true);
  const eventIds = [...new Set((memberships ?? []).map((item) => item.event_edition_id))];
  const membershipUnitIds = [...new Set((memberships ?? []).map((item) => item.organizational_unit_id))];
  const permissions = (memberships ?? []).flatMap((item) => asRows(item.role_assignments)
    .flatMap((assignment) => asRows(assignment.roles)).flatMap((role) => Array.isArray(role.permissions) ? role.permissions : []));
  const canCreate = permissions.includes("requests.manage");
  const empty = "00000000-0000-0000-0000-000000000000";
  const [requestResult, unitResult] = await Promise.all([
    supabase.from("coordination_requests").select("id,event_edition_id,requesting_unit_id,receiving_unit_id,title,details,required_deliverable,requested_due_on,agreed_due_on,priority,status,created_at").order("created_at", { ascending: false }).limit(150),
    supabase.from("organizational_units").select("id,event_edition_id,name,unit_type").in("event_edition_id", eventIds.length ? eventIds : [empty]).order("name"),
  ]);
  const requests = requestResult.data ?? [];
  const units = unitResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const myUnits = units.filter((unit) => membershipUnitIds.includes(unit.id));
  const requestErr = requestResult.error?.code === "42P01" || unitResult.error?.code === "42P01";

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
    <div className="mt-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Coordination / Cross-unit work</p><h1 className="mt-1 text-2xl font-semibold">Requests &amp; approvals</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Track who requested what, the receiving unit’s response, decisions, due dates, and follow-up.</p></div><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-900">{requests.length} visible requests</span></div>
    {requestErr && <MigrationNotice/>}
    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Request register</h2>{requests.length === 0 ? <div className="grid justify-items-center py-14 text-center"><ClipboardList size={28} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No cross-unit requests yet</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">A request stays in view for both the requesting and receiving units.</p></div> : <div className="mt-3 divide-y divide-slate-100">{requests.map((request) => <article key={request.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs text-slate-500">{unitNames.get(request.requesting_unit_id) ?? "Requesting unit"} <ArrowLeftRight className="mx-1 inline" size={12}/> {unitNames.get(request.receiving_unit_id) ?? "Receiving unit"}</p><h3 className="mt-1 font-semibold"><Link href={`/requests/${request.id}`} className="hover:text-teal-800">{request.title}</Link></h3></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-700">{request.status.replaceAll("_", " ")}</span></div><p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{request.details}</p><div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500"><span className="capitalize">{request.priority} priority</span>{request.requested_due_on && <span>Requested by {request.requested_due_on}</span>}{request.agreed_due_on && <span>Agreed {request.agreed_due_on}</span>}</div></article>)}</div>}</section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">New cross-unit request</h2>{!canCreate ? <p className="mt-3 text-sm leading-6 text-slate-500">A unit lead with request management permission can submit a request.</p> : myUnits.length === 0 ? <p className="mt-3 text-sm text-slate-500">Join an active unit before submitting a request.</p> : <form action={createCoordinationRequest} className="mt-4 space-y-3"><label className="block text-xs font-medium">Requesting unit<select required name="requestingUnitId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{myUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label className="block text-xs font-medium">Receiving unit<select required name="receivingUnitId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="">Choose unit</option>{units.filter((unit) => !membershipUnitIds.includes(unit.id) || myUnits.length > 1).map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.unit_type.replaceAll("_", " ")}</option>)}</select></label><label className="block text-xs font-medium">Request title<input required minLength={3} maxLength={180} name="title" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" placeholder="e.g. Confirm venue power requirements"/></label><label className="block text-xs font-medium">Details<textarea required minLength={5} maxLength={8000} name="details" rows={4} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="block text-xs font-medium">Expected deliverable<textarea maxLength={3000} name="deliverable" rows={2} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><div className="grid grid-cols-2 gap-2"><label className="text-xs font-medium">Due date<input type="date" name="dueOn" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-sm"/></label><label className="text-xs font-medium">Priority<select name="priority" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label></div><button className="h-10 w-full rounded-lg bg-[#0c3544] text-sm font-medium text-white">Submit request</button></form>}</section>
    </div>
  </div></main>;
}

function MigrationNotice() { return <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">The Phase 2 tables are not available yet. Apply the governance migration in Supabase to enable requests and approvals.</div>; }
