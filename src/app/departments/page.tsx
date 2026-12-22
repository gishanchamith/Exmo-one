import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, CalendarDays, CheckCircle2, CircleAlert, ClipboardList, FileBarChart2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

type CommitteeProgress = {
  event_edition_id: string;
  committee_unit_id: string;
  committee_name: string;
  active_member_count: number;
  active_volunteer_count: number;
  task_count: number;
  completed_task_count: number;
  overdue_task_count: number;
  blocked_task_count: number;
  open_request_count: number;
  latest_report_on: string | null;
  latest_report_status: string | null;
};
type CommitteeVolunteerCount = { event_edition_id: string; committee_unit_id: string; active_volunteer_count: number };

export default async function DepartmentsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships, error: membershipsError } = await supabase.from("memberships").select("event_edition_id,organizational_unit_id,is_active").eq("user_id", user.id).eq("is_active", true);
  const eventIds = [...new Set((memberships ?? []).map((item) => item.event_edition_id))];
  const empty = "00000000-0000-0000-0000-000000000000";
  const { data: units, error: unitsError } = await supabase.from("organizational_units").select("id,event_edition_id,parent_id,name,unit_type,is_active").in("event_edition_id", eventIds.length ? eventIds : [empty]).order("name");
  const [requestResult, riskResult, reportResult, progressResult, volunteerProgressResult] = await Promise.all([
    supabase.from("coordination_requests").select("id,requesting_unit_id,receiving_unit_id,status").limit(1000),
    supabase.from("risks_and_issues").select("id,organizational_unit_id,status,severity,risk_score").limit(1000),
    supabase.from("weekly_reports").select("id,organizational_unit_id,status,period_end").limit(1000),
    supabase.rpc("get_committee_progress_summary"),
    supabase.rpc("get_committee_volunteer_summary"),
  ]);
  const requests = requestResult.data ?? [];
  const risks = riskResult.data ?? [];
  const reports = reportResult.data ?? [];
  const committeeProgress = (progressResult.data ?? []) as CommitteeProgress[];
  const volunteerCounts = new Map(((volunteerProgressResult.data ?? []) as CommitteeVolunteerCount[]).map((item) => [`${item.event_edition_id}:${item.committee_unit_id}`, item.active_volunteer_count]));
  const children = new Map<string, typeof units>();
  for (const unit of units ?? []) {
    const key = unit.parent_id ?? "root";
    children.set(key, [...(children.get(key) ?? []), unit]);
  }

  function branch(parent: string | null, depth = 0): React.ReactNode {
    return (children.get(parent ?? "root") ?? []).map((unit) => {
      const unitRequests = requests.filter((request) => request.requesting_unit_id === unit.id || request.receiving_unit_id === unit.id);
      const openRisks = risks.filter((risk) => risk.organizational_unit_id === unit.id && !["resolved", "closed"].includes(risk.status));
      const latest = reports.filter((report) => report.organizational_unit_id === unit.id).sort((a, b) => b.period_end.localeCompare(a.period_end))[0];
      const inScope = (memberships ?? []).some((membership) => membership.organizational_unit_id === unit.id);
      return <article key={unit.id} style={{ marginLeft: `${depth * 18}px` }} className="mb-2 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-2"><Building2 size={17} className="text-teal-800"/><div><h2 className="font-semibold">{unit.name}</h2><p className="text-xs capitalize text-slate-500">{unit.unit_type.replaceAll("_", " ")}{!unit.is_active ? " · inactive" : ""}</p></div></div><span className={`rounded-full px-2.5 py-1 text-xs ${latest ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`}>{latest ? `Latest report ${latest.period_end}` : "No report submitted"}</span></div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric icon={<ClipboardList size={14}/>} label="Open requests" value={unitRequests.filter((request) => !["completed", "rejected", "cancelled"].includes(request.status)).length}/><Metric icon={<CircleAlert size={14}/>} label="Open risks" value={openRisks.length}/><Metric icon={<FileBarChart2 size={14}/>} label="Reports" value={reports.filter((report) => report.organizational_unit_id === unit.id).length}/><Metric icon={<CheckCircle2 size={14}/>} label="Latest status" value={latest?.status ?? "—"}/></div>
        {!inScope && <p className="mt-3 text-[11px] text-slate-400">Summary is visible through event governance access. Record details remain permission scoped.</p>}
        {branch(unit.id, depth + 1)}
      </article>;
    });
  }

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl">
    <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
    <div className="mt-4"><p className="text-sm text-slate-500">Committee coordination / Faculties &amp; departments</p><h1 className="mt-1 text-2xl font-semibold">Committee progress &amp; departments</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Committee heads and executive officers can compare team-level delivery, volunteer capacity, blockers, and reporting freshness. Counts are shared without exposing contact details or report narratives.</p></div>
    {(membershipsError||unitsError)&&<div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">The organization scope could not load. Check the foundation migrations and your active membership.</div>}
    {(requestResult.error||riskResult.error||reportResult.error)&&<div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Some committee indicators are unavailable. Check Phase 2 migrations and your unit permissions.</div>}
    {progressResult.error&&<div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Shared committee scorecards could not load. Check the HR committee progress migration and your role assignment.</div>}
    {volunteerProgressResult.error&&<div role="status" className="mt-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">Cross-committee volunteer totals are not available yet. Apply the latest member and HR summary migration to include active secondary assignments.</div>}
    {committeeProgress.length > 0 && <section className="mt-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">Main committee scorecards</h2><p className="mt-1 text-xs text-slate-500">Task completion is shown as a rate so raw task volume does not turn into a team ranking.</p></div><span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-900">Shared team measures</span></div>
      <div className="grid gap-4 lg:grid-cols-2">{committeeProgress.map((item) => {
        const completionRate = item.task_count ? Math.round(item.completed_task_count / item.task_count * 100) : null;
        const activeVolunteerCount = volunteerCounts.get(`${item.event_edition_id}:${item.committee_unit_id}`) ?? item.active_volunteer_count;
        return <article key={`${item.event_edition_id}-${item.committee_unit_id}`} className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-slate-500">Committee</p><h3 className="mt-1 font-semibold">{item.committee_name}</h3></div><span className={`rounded-full px-2.5 py-1 text-xs ${item.latest_report_on ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`}>{item.latest_report_on ? `Report ${item.latest_report_on}` : "Report not submitted"}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3"><Metric icon={<Users size={14}/>} label="Active members" value={item.active_member_count}/><Metric icon={<Users size={14}/>} label="Active volunteer reach" value={activeVolunteerCount}/><Metric icon={<CheckCircle2 size={14}/>} label="Task completion" value={completionRate === null ? "No tasks" : `${completionRate}%`}/><Metric icon={<CalendarDays size={14}/>} label="Tracked tasks" value={item.task_count}/><Metric icon={<CircleAlert size={14}/>} label="Overdue / blocked" value={`${item.overdue_task_count} / ${item.blocked_task_count}`}/><Metric icon={<ClipboardList size={14}/>} label="Open unit requests" value={item.open_request_count}/></div>
        </article>;
      })}</div>
      <p className="mt-3 text-[11px] leading-5 text-slate-500">These are unit-level indicators for planning and peer learning. They do not assess individual volunteers and are not a leaderboard.</p>
    </section>}
    {committeeProgress.length===0&&!progressResult.error&&<p className="mt-5 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-500">Cross-committee scorecards are available to committee heads and executive officers. Unit details remain scoped to your memberships.</p>}
    <section className="mt-7">{(units ?? []).length ? branch(null) : <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"><Building2 size={28} className="mx-auto text-slate-300"/><h2 className="mt-3 font-semibold">No departments are visible</h2><p className="mt-1 text-sm text-slate-500">An active organization membership is needed to open unit workspaces.</p></div>}</section>
    <div className="mt-5 flex flex-wrap gap-2"><Link href="/requests" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Request register</Link><Link href="/risks" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Risk register</Link><Link href="/reports" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Weekly reports</Link></div>
  </div></main>;
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return <div className="rounded-lg bg-slate-50 px-3 py-2"><p className="flex items-center gap-1 text-[10px] text-slate-500">{icon}{label}</p><p className="mt-1 text-sm font-semibold capitalize">{value}</p></div>;
}
