import Link from "next/link";
import { InlineWorkForm } from "@/components/inline-work-form";
import { notFound } from "next/navigation";
import { committeeWork } from "@/lib/committee-work";
import { addRequestComment, assignRequestApprover, decideRequestApproval, updateCoordinationRequestStatus } from "@/app/coordination/actions";

export const instant = false;
const nextStatuses: Record<string, string[]> = {
  submitted: ["acknowledged", "clarification_required", "accepted", "rejected", "cancelled", "escalated"],
  acknowledged: ["clarification_required", "accepted", "rejected", "cancelled", "escalated"],
  clarification_required: ["submitted", "accepted", "rejected", "cancelled", "escalated"],
  accepted: ["assigned", "cancelled", "escalated"], assigned: ["in_progress", "cancelled", "escalated"],
  in_progress: ["submitted_for_acceptance", "cancelled", "escalated"],
  submitted_for_acceptance: ["completed", "clarification_required", "escalated"],
  escalated: ["accepted", "rejected", "assigned", "in_progress", "cancelled"],
};

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const {supabase,user,can,units,activeMemberships}=await committeeWork();
  const { data: request, error } = await supabase.from("coordination_requests")
    .select("id,event_edition_id,requesting_unit_id,receiving_unit_id,title,details,required_deliverable,requested_due_on,agreed_due_on,priority,status,created_at")
    .eq("id", id).maybeSingle();
  if (!request && !error) notFound();
  const [commentsResult, historyResult, approvalsResult] = request ? await Promise.all([
    supabase.from("request_comments").select("id,author_id,body,created_at").eq("request_id", id).order("created_at"),
    supabase.from("request_status_history").select("id,from_status,to_status,actor_id,note,changed_at").eq("request_id", id).order("changed_at"),
    supabase.from("request_approvals").select("id,approver_membership_id,status,rationale,requested_at,decided_at,decided_by").eq("request_id", id).order("requested_at"),
  ]) : [null, null, null];
  if (!request) return <main className="mx-auto max-w-3xl p-8"><Link href="/requests" className="text-sm text-teal-800">← Requests</Link><h1 className="mt-4 text-xl font-semibold">Request details are not available</h1><p className="mt-2 text-sm text-slate-500">{error?.code === "42P01" ? "Apply the Phase 2 governance migration in Supabase." : "This request may have been removed or is outside your access scope."}</p></main>;
  const sender=can(request.requesting_unit_id,"requests.manage");
  const receiver=can(request.receiving_unit_id,"requests.manage");
  const canReview=can(request.receiving_unit_id,"requests.review");
  const allowedStatuses=(nextStatuses[request.status]??[]).filter(status=>{
    if(status==="escalated"||status==="cancelled") return sender||receiver;
    if(status==="completed"||status==="submitted"||request.status==="submitted_for_acceptance"&&status==="clarification_required") return sender;
    return receiver;
  });
  const unitNames=new Map(units.map(u=>[u.id,u.name]));
  const [receivingMembers,directory]=await Promise.all([
    canReview ? supabase.from("memberships").select("id,user_id,title").eq("organizational_unit_id",request.receiving_unit_id).eq("is_active",true).or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`) : Promise.resolve({data:[]}),
    supabase.rpc("get_member_directory",{search_text:null}),
  ]);
  const personNames=new Map<string,string>((directory.data??[]).map((p:{user_id:string;full_name:string})=>[p.user_id,p.full_name]));
  const myMembershipIds=new Set(activeMemberships.map(m=>m.id));
  const labels=new Map((receivingMembers.data??[]).map(m=>[m.id,personNames.get(m.user_id)??m.title??"Committee member"]));
  const approverOptions=(receivingMembers.data??[]).filter(member=>!(approvalsResult?.data??[]).some(approval=>approval.approver_membership_id===member.id));
  const canAssignApproval=canReview && !["completed","cancelled","rejected"].includes(request.status) && approverOptions.length>0;
  const canComment=sender||receiver||activeMemberships.some(m=>[request.requesting_unit_id,request.receiving_unit_id].includes(m.organizational_unit_id));

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-4xl"><Link href="/requests" className="text-sm text-teal-800">← Requests</Link>
    <div className="mt-4 flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-slate-500">{unitNames.get(request.requesting_unit_id) ?? "Requesting unit"} → {unitNames.get(request.receiving_unit_id) ?? "Receiving unit"}</p><h1 className="mt-1 text-2xl font-semibold">{request.title}</h1><p className="mt-2 text-sm text-slate-500">{request.priority} priority · Created {new Date(request.created_at).toLocaleDateString()}</p></div><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium capitalize text-teal-900">{request.status.replaceAll("_", " ")}</span></div>
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]"><div className="space-y-5"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Request details</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{request.details}</p>{request.required_deliverable && <div className="mt-4 rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-500">EXPECTED DELIVERABLE</p><p className="mt-1 whitespace-pre-wrap text-sm">{request.required_deliverable}</p></div>}<div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500"><span>Requested due: {request.requested_due_on ?? "Not set"}</span><span>Agreed due: {request.agreed_due_on ?? "Not set"}</span></div></section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Approvals</h2>{(approvalsResult?.data ?? []).length === 0 ? <p className="mt-3 text-sm text-slate-500">No approver assigned yet.</p> : <div className="mt-3 divide-y divide-slate-100">{(approvalsResult?.data ?? []).map((approval) => <article key={approval.id} className="py-3"><div className="flex justify-between gap-3"><div><p className="text-sm font-medium">{labels.get(approval.approver_membership_id) ?? "Assigned approver"}</p><p className="mt-1 text-xs capitalize text-slate-500">{approval.status.replaceAll("_", " ")}</p></div>{approval.decided_at && <time className="text-xs text-slate-400">{new Date(approval.decided_at).toLocaleDateString()}</time>}</div>{approval.rationale && <p className="mt-2 text-sm text-slate-600">{approval.rationale}</p>}{approval.status === "pending" && myMembershipIds.has(approval.approver_membership_id) && <InlineWorkForm action={decideRequestApproval} className="mt-3 space-y-2"><input type="hidden" name="requestId" value={request.id}/><input type="hidden" name="approvalId" value={approval.id}/><textarea name="rationale" maxLength={3000} rows={2} placeholder="Decision rationale" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/><div className="flex gap-2">{["approved", "changes_requested", "rejected"].map((decision) => <button key={decision} name="status" value={decision} className="rounded-lg border border-slate-300 px-3 py-2 text-xs capitalize">{decision.replaceAll("_", " ")}</button>)}</div></InlineWorkForm>}</article>)}</div>}
        {canAssignApproval && <InlineWorkForm action={assignRequestApprover} className="mt-4 flex gap-2 border-t border-slate-100 pt-4"><input type="hidden" name="requestId" value={request.id}/><select required aria-label="Approver" name="membershipId" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm">{approverOptions.map((member) => <option key={member.id} value={member.id}>{labels.get(member.id)}</option>)}</select><button className="rounded-lg bg-[#0c3544] px-3 text-xs font-medium text-white">Assign</button></InlineWorkForm>}</section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Discussion</h2>{canComment&&<InlineWorkForm action={addRequestComment} className="mt-3 flex gap-2"><input type="hidden" name="requestId" value={request.id}/><input name="body" required maxLength={5000} placeholder="Add a coordination update" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm"/><button className="rounded-lg border border-teal-800 px-3 text-xs font-medium text-teal-900">Comment</button></InlineWorkForm>}<div className="mt-3 divide-y divide-slate-100">{(commentsResult?.data ?? []).map((comment) => <article key={comment.id} className="py-3"><p className="whitespace-pre-wrap text-sm text-slate-700">{comment.body}</p><p className="mt-1 text-[11px] text-slate-400">{comment.author_id === user.id ? "You" : personNames.get(comment.author_id) ?? "Committee member"} · {new Date(comment.created_at).toLocaleString()}</p></article>)}</div></section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Status history</h2><div className="mt-3 divide-y divide-slate-100">{(historyResult?.data ?? []).map((item) => <p key={item.id} className="py-2 text-sm"><span className="capitalize">{item.from_status ? item.from_status.replaceAll("_", " ") + " → " : "Created as "}{item.to_status.replaceAll("_", " ")}</span><span className="float-right text-xs text-slate-400">{new Date(item.changed_at).toLocaleString()}</span>{item.note && <span className="mt-1 block text-xs text-slate-500">{item.note}</span>}</p>)}</div></section></div>
      <aside className="space-y-5"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Update status</h2>{allowedStatuses.length > 0 ? <InlineWorkForm action={updateCoordinationRequestStatus} className="mt-3 space-y-2"><input type="hidden" name="requestId" value={request.id}/><select name="status" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{allowedStatuses.map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select><button className="h-10 w-full rounded-lg bg-[#0c3544] text-sm font-medium text-white">Save status</button></InlineWorkForm> : <p className="mt-2 text-sm text-slate-500">No workflow action is available to your role at this stage.</p>}</section><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Workflow guide</h2><p className="mt-2 text-xs leading-5 text-slate-500">Submitted → acknowledged → accepted → assigned → in progress → submitted for acceptance → completed. Clarification, rejection, cancellation, and escalation are recorded in the status history.</p></section></aside></div>
  </div></main>;
}

