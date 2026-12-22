import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, FileBarChart2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { CreateWeeklyReportDialog } from "./create-weekly-report-dialog";

export const instant = false;

type Membership = {
  event_edition_id: string;
  organizational_unit_id: string;
  is_active: boolean;
  ends_at: string | null;
  role_assignments?: unknown;
};

function hasPermission(membership: Membership, permission: string) {
  return asRows(membership.role_assignments as { roles?: unknown }[] | { roles?: unknown } | null)
    .some((assignment) => asRows(assignment.roles as { permissions?: unknown }[] | { permissions?: unknown } | null)
      .some((role) => Array.isArray(role.permissions) && role.permissions.includes(permission)));
}

export default async function ReportsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membershipRows, error: membershipError } = await supabase.from("memberships")
    .select("event_edition_id,organizational_unit_id,is_active,ends_at,role_assignments(roles(permissions))")
    .eq("user_id", user.id).eq("is_active", true);
  const now = new Date().getTime();
  const memberships = (membershipRows ?? []).filter((membership) => !membership.ends_at || new Date(membership.ends_at).getTime() > now) as Membership[];
  const eventIds = [...new Set(memberships.map((membership) => membership.event_edition_id))];
  const eventReportManagerIds = new Set(memberships.filter((membership) => hasPermission(membership, "reports.manage"))
    .map((membership) => membership.event_edition_id));

  const [reportResult, unitResult] = await Promise.all([
    supabase.from("weekly_reports")
      .select("id,event_edition_id,organizational_unit_id,period_start,period_end,status,summary,completed_this_week,blockers,decisions_needed,priorities_next_week,submitted_at,review_note,reviewed_at")
      .order("period_end", { ascending: false }).limit(150),
    eventIds.length
      ? supabase.from("organizational_units").select("id,event_edition_id,name,unit_type").in("event_edition_id", eventIds).order("name")
      : Promise.resolve({ data: [], error: null }),
  ]);
  const reports = reportResult.data ?? [];
  const units = unitResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const createUnits = units.filter((unit) => memberships.some((membership) => membership.organizational_unit_id === unit.id
    && (hasPermission(membership, "reports.submit") || eventReportManagerIds.has(unit.event_edition_id))));

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-7xl">
      <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
      <header className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500">Committee Work / Weekly reporting</p>
          <h1 className="mt-1 text-2xl font-semibold">Weekly reports</h1>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">The written account of what each committee completed, what is blocked, what decisions it needs, and what comes next.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-full bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-900">{reports.length} reports visible to you</span>
          {createUnits.length > 0 && <CreateWeeklyReportDialog units={createUnits} />}
        </div>
      </header>

      {reportResult.error && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Weekly reports could not load. Check the report visibility migration and your account access.</div>}
      {(membershipError || unitResult.error) && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your committee memberships could not load, so report creation options may be incomplete.</div>}

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <div className="flex items-center gap-2"><FileBarChart2 size={18} className="text-teal-800"/><h2 className="text-lg font-semibold">Report history</h2></div>
        {reports.length === 0 ? <div className="grid justify-items-center py-16 text-center">
          <FileBarChart2 size={32} className="text-slate-300"/>
          <p className="mt-3 text-sm font-medium">No reports in your committee scope</p>
          <p className="mt-1 max-w-md text-sm leading-6 text-slate-500">You can read your committee’s reports and its subcommittee reports. Reports from unrelated committees stay private to their committee branch.</p>
        </div> : <div className="mt-3 divide-y divide-slate-100">{reports.map((report) => <article key={report.id} className="py-5 first:pt-3 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-teal-800">{unitNames.get(report.organizational_unit_id) ?? "Committee"} · {report.period_start} – {report.period_end}</p>
              <h3 className="mt-1 text-base font-semibold text-slate-950">Weekly report</h3>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs capitalize ${report.status === "reviewed" ? "bg-teal-50 text-teal-900" : report.status === "submitted" ? "bg-sky-50 text-sky-900" : "bg-slate-100 text-slate-700"}`}>{report.status}</span>
          </div>
          <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.summary || "No executive summary has been added yet."}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-500">
            {report.completed_this_week && <span className="rounded-full bg-slate-50 px-2.5 py-1">Completed work recorded</span>}
            {report.blockers && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-900">Blockers recorded</span>}
            {report.decisions_needed && <span className="rounded-full bg-violet-50 px-2.5 py-1 text-violet-900">Decision needed</span>}
            {report.priorities_next_week && <span className="rounded-full bg-slate-50 px-2.5 py-1">Next priorities recorded</span>}
            {report.review_note && <span className="rounded-full bg-teal-50 px-2.5 py-1 text-teal-900">Reviewer note</span>}
          </div>
          <Link href={`/reports/${report.id}`} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:text-teal-700">Read full report <ArrowRight size={15}/></Link>
        </article>)}</div>}
      </section>
    </div>
  </main>;
}
