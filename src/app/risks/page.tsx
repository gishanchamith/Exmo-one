import Link from "next/link";
import { InlineWorkForm } from "@/components/inline-work-form";
import { ShieldAlert } from "lucide-react";
import { committeeWork } from "@/lib/committee-work";
import { WorkForm } from "@/components/work-form";
import { RiskFields } from "./risk-fields";
import { createRiskIssue, updateRiskIssueStatus } from "@/app/coordination/actions";

export const instant = false;

export default async function RisksPage() {
  const {supabase,eventId,units,managed,can,error}=await committeeWork();
  const riskResult=await supabase.from("risks_and_issues").select("id,organizational_unit_id,record_type,title,description,category,probability,impact,risk_score,severity,status,visibility,mitigation_plan,contingency_plan,due_on,created_at").eq("event_edition_id",eventId).order("risk_score",{ascending:false}).limit(200);
  const items=riskResult.data??[];
  const names=new Map(units.map(u=>[u.id,u.name]));
  const reporters=managed("risks.manage","risks.create");
  const missing=error||riskResult.error;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl"><Link href="/" className="text-sm text-teal-800">← Dashboard</Link><div className="mt-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Coordination / Risk management</p><h1 className="mt-1 text-2xl font-semibold">Risks &amp; issues</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Record probability, impact, mitigation and contingency owners early, then track the response.</p></div>{reporters.length>0&&<WorkForm title="Record risk or issue" action={createRiskIssue}><RiskFields units={reporters}/></WorkForm>}</div>
    {missing && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Risks could not be fully loaded. Refresh or contact your administrator.</div>}
    <div className="mt-6 space-y-5"><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Risk register</h2>{items.length === 0 ? <div className="grid justify-items-center py-14 text-center"><ShieldAlert size={29} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No risks or issues recorded</p><p className="mt-1 text-xs text-slate-500">Use the register when an uncertainty or active problem needs an owner and response.</p></div> : <div className="mt-3 divide-y divide-slate-100">{items.map((item) => <article key={item.id} className="py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-slate-500">{names.get(item.organizational_unit_id) ?? "Organizational unit"} · {item.record_type} · {item.category}</p><h3 className="mt-1 font-semibold">{item.title}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.risk_score >= 16 ? "bg-red-50 text-red-800" : item.risk_score >= 9 ? "bg-orange-50 text-orange-800" : "bg-slate-100 text-slate-700"}`}>Score {item.risk_score} / 25</span></div><p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>{item.mitigation_plan && <p className="mt-2 text-xs leading-5 text-slate-500"><b>Mitigation:</b> {item.mitigation_plan}</p>}{item.contingency_plan && <p className="mt-1 text-xs leading-5 text-slate-500"><b>Contingency:</b> {item.contingency_plan}</p>}<div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500"><span className="capitalize">{item.severity} · {item.status.replaceAll("_", " ")}</span>{item.due_on && <span>Due {item.due_on}</span>}{can(item.organizational_unit_id,"risks.manage") && <InlineWorkForm action={updateRiskIssueStatus} className="ml-auto flex gap-1"><input type="hidden" name="id" value={item.id}/><select name="status" defaultValue={item.status} className="h-8 rounded border border-slate-300 bg-white px-2 text-xs"><option value="open">Open</option><option value="mitigating">Mitigating</option><option value="accepted">Accepted</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select><button className="rounded border border-slate-300 px-2">Update</button></InlineWorkForm>}</div></article>)}</div>}</section>

    </div></div></main>;
}
