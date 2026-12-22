import Link from "next/link";
import { ArrowLeftRight, ClipboardList } from "lucide-react";
import { committeeWork } from "@/lib/committee-work";
import { WorkForm } from "@/components/work-form";
import { RequestFields } from "./request-fields";
import { createCoordinationRequest } from "@/app/coordination/actions";

export const instant = false;

export default async function RequestsPage() {
  const {supabase,eventId,units,managed,error} = await committeeWork();
  const requestResult = await supabase.from("coordination_requests").select("id,event_edition_id,requesting_unit_id,receiving_unit_id,title,details,required_deliverable,requested_due_on,agreed_due_on,priority,status,created_at").eq("event_edition_id",eventId).order("created_at",{ascending:false}).limit(150);
  const requests=requestResult.data??[];
  const unitNames=new Map(units.map(u=>[u.id,u.name]));
  const senders=managed("requests.manage");
  const requestErr=error||requestResult.error;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
    <div className="mt-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Coordination / Cross-unit work</p><h1 className="mt-1 text-2xl font-semibold">Requests &amp; approvals</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Track who requested what, the receiving unit’s response, decisions, due dates, and follow-up.</p></div>{senders.length>0&&<WorkForm title="New cross-unit request" action={createCoordinationRequest} submitLabel="Send request"><RequestFields units={units} senders={senders}/></WorkForm>}</div>
    {requestErr && <MigrationNotice/>}
    <div className="mt-6 space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Request register</h2>{requests.length === 0 ? <div className="grid justify-items-center py-14 text-center"><ClipboardList size={28} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No cross-unit requests yet</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">A request stays in view for both the requesting and receiving units.</p></div> : <div className="mt-3 divide-y divide-slate-100">{requests.map((request) => <article key={request.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs text-slate-500">{unitNames.get(request.requesting_unit_id) ?? "Requesting unit"} <ArrowLeftRight className="mx-1 inline" size={12}/> {unitNames.get(request.receiving_unit_id) ?? "Receiving unit"}</p><h3 className="mt-1 font-semibold"><Link href={`/requests/${request.id}`} className="hover:text-teal-800">{request.title}</Link></h3></div><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs capitalize text-slate-700">{request.status.replaceAll("_", " ")}</span></div><p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{request.details}</p><div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500"><span className="capitalize">{request.priority} priority</span>{request.requested_due_on && <span>Requested by {request.requested_due_on}</span>}{request.agreed_due_on && <span>Agreed {request.agreed_due_on}</span>}</div></article>)}</div>}</section>

    </div>
  </div></main>;
}

function MigrationNotice() { return <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Requests could not be fully loaded. Refresh or contact your administrator.</div>; }
