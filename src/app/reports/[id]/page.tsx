import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarDays, CheckCircle2, CircleDashed, FileBarChart2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { MeetingSummaryContent } from "@/app/meetings/meeting-summary-content";
import { MeetingSummaryReader } from "@/app/meetings/meeting-summary-reader";
import { reviewWeeklyReport, submitWeeklyReport, updateWeeklyReportDraft } from "@/app/coordination/actions";

export const instant = false;

type Membership = {
  id: string;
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

function formatPeriodDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T12:00:00.000Z`));
}

export default async function WeeklyReportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: report } = await supabase.from("weekly_reports")
    .select("id,event_edition_id,organizational_unit_id,period_start,period_end,status,summary,completed_this_week,blockers,decisions_needed,priorities_next_week,metric_snapshot,submitted_by_membership_id,submitted_at,review_note,reviewed_at,created_at,updated_at")
    .eq("id", id).maybeSingle();
  if (!report) notFound();

  const [unitResult, membershipResult] = await Promise.all([
    supabase.from("organizational_units").select("name,unit_type").eq("id", report.organizational_unit_id).maybeSingle(),
    supabase.from("memberships").select("id,organizational_unit_id,is_active,ends_at,role_assignments(roles(permissions))")
      .eq("user_id", user.id).eq("event_edition_id", report.event_edition_id).eq("is_active", true),
  ]);
  const now = new Date().getTime();
  const memberships = (membershipResult.data ?? []).filter((membership) => !membership.ends_at || new Date(membership.ends_at).getTime() > now) as Membership[];
  const membershipIds = new Set(memberships.map((membership) => membership.id));
  const reportReviewerUnitIds = new Set(memberships.filter((membership) => hasPermission(membership, "reports.review"))
    .map((membership) => membership.organizational_unit_id));
  const canReviewAll = memberships.some((membership) => hasPermission(membership, "reports.review_all"));
  const canReview = canReviewAll || reportReviewerUnitIds.has(report.organizational_unit_id);
  const isAuthor = membershipIds.has(report.submitted_by_membership_id);
  const canEditDraft = report.status === "draft" && (isAuthor || canReview);
  const unitName = unitResult.data?.name ?? "Committee unit";
  const reportPeriod = `${formatPeriodDate(report.period_start)} – ${formatPeriodDate(report.period_end)}`;
  const updatedAt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" })
    .format(new Date(report.updated_at));

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-7xl">
      <Link href="/reports" className="inline-flex items-center gap-1 text-sm text-teal-800"><ArrowLeft size={15}/> Weekly reports</Link>
      <header className="mt-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
        <p className="text-sm text-slate-500">{unitName} · {unitResult.data?.unit_type?.replaceAll("_", " ") ?? "committee"}</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">Weekly report</h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5"><CalendarDays size={15}/>{reportPeriod}</span>
          <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${report.status === "reviewed" ? "bg-teal-50 text-teal-900" : report.status === "submitted" ? "bg-sky-50 text-sky-900" : "bg-slate-100 text-slate-700"}`}>{report.status}</span>
          <span className="text-xs text-slate-500">Updated {updatedAt}</span>
        </div>
      </header>

      <section aria-labelledby="weekly-report-summary-heading" className="mt-5 rounded-2xl border border-teal-100 bg-white p-8 shadow-sm sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">Primary report</p>
            <h2 id="weekly-report-summary-heading" className="mt-1 text-2xl font-semibold text-slate-950">Executive summary</h2>
            <p className="mt-1 text-base text-slate-500">The main account of this committee’s progress and what needs attention.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <MeetingSummaryReader summary={report.summary}/>
            {canEditDraft && <span className="rounded-full bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">Draft editing available</span>}
          </div>
        </div>
        {canEditDraft ? <form action={updateWeeklyReportDraft} className="mt-6 space-y-5">
          <input type="hidden" name="id" value={report.id}/>
          <label className="block text-sm font-semibold text-slate-800">Executive summary<textarea name="summary" maxLength={10000} rows={14} defaultValue={report.summary} placeholder="Summarize what changed, what the committee achieved, and what needs attention." aria-label="Weekly report executive summary" className="mt-2 min-h-[50vh] w-full resize-y rounded-xl border border-slate-300 bg-slate-50 px-5 py-5 text-lg font-normal leading-8 text-slate-800 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-100"/></label>
          <p className="-mt-3 text-xs text-slate-500">Use blank lines for paragraphs, ## for headings, - for bullets, and **bold** for emphasis.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-800">Completed this week<textarea name="completed" maxLength={6000} rows={5} defaultValue={report.completed_this_week} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-normal leading-6 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"/></label>
            <label className="block text-sm font-semibold text-slate-800">Blockers<textarea name="blockers" maxLength={6000} rows={5} defaultValue={report.blockers} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-normal leading-6 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"/></label>
            <label className="block text-sm font-semibold text-slate-800">Decisions needed<textarea name="decisions" maxLength={6000} rows={5} defaultValue={report.decisions_needed} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-normal leading-6 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"/></label>
            <label className="block text-sm font-semibold text-slate-800">Priorities next week<textarea name="priorities" maxLength={6000} rows={5} defaultValue={report.priorities_next_week} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-normal leading-6 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-100"/></label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">A submitted report keeps this summary and its metric snapshot as the official weekly record.</p>
            <button className="h-10 rounded-lg bg-[#0c3544] px-5 text-sm font-medium text-white hover:bg-[#155064]">Save draft</button>
          </div>
        </form> : report.summary.trim() ? <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50/80 px-7 py-8 sm:px-10 sm:py-10"><MeetingSummaryContent summary={report.summary}/></div> : <p className="mt-5 rounded-xl bg-slate-50 px-5 py-6 text-lg leading-8 text-slate-500">No executive summary has been added yet.</p>}
        {isAuthor && report.status === "draft" && <form action={submitWeeklyReport} className="mt-5 border-t border-slate-100 pt-4"><input type="hidden" name="id" value={report.id}/><button className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-5 text-sm font-medium text-white hover:bg-[#155064]"><FileBarChart2 size={15}/>Submit report and capture metrics</button></form>}
      </section>

      {report.status !== "draft" && <section className="mt-5 grid gap-4 lg:grid-cols-2">
        {[{ title: "Completed this week", value: report.completed_this_week, icon: <CheckCircle2 size={16}/> }, { title: "Blockers", value: report.blockers, icon: <CircleDashed size={16}/> }, { title: "Decisions needed", value: report.decisions_needed, icon: <FileBarChart2 size={16}/> }, { title: "Priorities next week", value: report.priorities_next_week, icon: <CalendarDays size={16}/> }].map((section) => <article key={section.title} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">{section.icon}{section.title}</h2>
          {section.value ? <div className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">{section.value}</div> : <p className="mt-3 text-sm text-slate-400">Nothing recorded.</p>}
        </article>)}
      </section>}

      {report.status !== "draft" && <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="font-semibold">Review and submitted metrics</h2>
        {report.submitted_at && <p className="mt-2 text-sm text-slate-600">Submitted {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(report.submitted_at))}</p>}
        {report.review_note && <div className="mt-3 rounded-lg bg-teal-50 p-4 text-sm leading-6 text-teal-950"><p className="text-xs font-semibold uppercase tracking-wide text-teal-900">Reviewer note</p><p className="mt-1 whitespace-pre-wrap">{report.review_note}</p>{report.reviewed_at && <p className="mt-2 text-xs text-teal-800">Reviewed {new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(report.reviewed_at))}</p>}</div>}
        {report.metric_snapshot && <details className="mt-4 rounded-lg bg-slate-50 px-4 py-3"><summary className="cursor-pointer text-sm font-medium text-slate-700">System metrics captured at submission</summary><pre className="mt-3 overflow-auto text-xs leading-5 text-slate-600">{JSON.stringify(report.metric_snapshot, null, 2)}</pre></details>}
        {report.status === "submitted" && canReview && <form action={reviewWeeklyReport} className="mt-4 flex flex-wrap gap-2"><input type="hidden" name="id" value={report.id}/><input name="note" maxLength={3000} placeholder="Review note (optional)" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm"/><button className="h-10 rounded-lg bg-teal-800 px-4 text-sm font-medium text-white">Mark reviewed</button></form>}
        {report.status === "submitted" && !canReview && <p className="mt-3 text-xs text-slate-500">This report is submitted and awaiting review.</p>}
      </section>}
    </div>
  </main>;
}
