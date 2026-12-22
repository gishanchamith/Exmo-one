import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, ArrowLeft, Download, FileText, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { addEventLesson, archiveEvent, reviewCloseoutReport, saveCloseoutReport, submitCloseoutReport } from "./actions";

export const instant = false;

type PermissionMap = Map<string, Set<string>>;

export default async function PostEventPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [eventResult, membershipResult] = await Promise.all([
    supabase.from("event_editions").select("id,name,year,phase,is_archived,archived_at").order("year", { ascending: false }),
    supabase.from("memberships").select("event_edition_id,organizational_unit_id,role_assignments(roles(permissions))").eq("user_id", user.id).eq("is_active", true),
  ]);
  const events = eventResult.data ?? [];
  const eventPermissions: PermissionMap = new Map();
  const unitPermissions: PermissionMap = new Map();
  for (const membership of membershipResult.data ?? []) {
    const permissions = asRows(membership.role_assignments).flatMap((assignment) => asRows(assignment.roles)).flatMap((role) => Array.isArray(role.permissions) ? role.permissions : []);
    for (const permission of permissions) {
      const eventSet = eventPermissions.get(membership.event_edition_id) ?? new Set<string>();
      eventSet.add(permission);
      eventPermissions.set(membership.event_edition_id, eventSet);
      const unitSet = unitPermissions.get(membership.organizational_unit_id) ?? new Set<string>();
      unitSet.add(permission);
      unitPermissions.set(membership.organizational_unit_id, unitSet);
    }
  }
  const eventIds = events.map((event) => event.id);
  const none = "00000000-0000-0000-0000-000000000000";
  const [reportResult, lessonResult, unitResult] = await Promise.all([
    supabase.from("post_event_reports").select("event_edition_id,status,attendance_count,outcomes_summary,achievements,lessons,recommendations,drive_folder_url,submitted_at,review_note,reviewed_at").in("event_edition_id", eventIds.length ? eventIds : [none]),
    supabase.from("event_lessons").select("id,event_edition_id,organizational_unit_id,category,title,what_worked,challenge,recommendation,drive_url,visibility,created_at").in("event_edition_id", eventIds.length ? eventIds : [none]).order("created_at", { ascending: false }).limit(150),
    supabase.from("organizational_units").select("id,event_edition_id,name").in("event_edition_id", eventIds.length ? eventIds : [none]).order("name"),
  ]);
  const reports = new Map((reportResult.data ?? []).map((report) => [report.event_edition_id, report]));
  const units = unitResult.data ?? [];
  const unitNames = new Map(units.map((unit) => [unit.id, unit.name]));
  const contributeUnits = units.filter((unit) => unitPermissions.get(unit.id)?.has("post_event.contribute") || eventPermissions.get(unit.event_edition_id)?.has("post_event.manage"));
  const reportsMissing = reportResult.error?.code === "42P01";

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <Link href="/" className="inline-flex items-center gap-2 text-sm text-teal-800"><ArrowLeft size={15}/> Dashboard</Link>
    <div className="mt-4 flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-slate-500">Post-event / Closeout</p><h1 className="mt-1 text-2xl font-semibold">Event closeout and lessons</h1><p className="mt-1 max-w-3xl text-sm text-slate-600">Record outcomes, attendance, lessons, next-event recommendations, and the Google Drive evidence folder. Approved reports support read-only event archival.</p></div><div className="flex gap-2"><Link href="/search" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm"><Search size={15}/> Search</Link><Link href="/exports" className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm"><Download size={15}/> Exports</Link></div></div>
    {reportsMissing && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Apply the Phase 5 migration in Supabase to enable closeout and archival.</div>}
    {eventResult.error && !reportsMissing && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Event editions could not be loaded for your membership.</div>}
    <div className="mt-6 space-y-5">{events.map((event) => {
      const report = reports.get(event.id);
      const permissions = eventPermissions.get(event.id) ?? new Set<string>();
      const canManage = permissions.has("post_event.manage");
      const canReview = permissions.has("post_event.review");
      const canArchive = permissions.has("event.archive");
      const canEdit = canManage && (!report || report.status === "draft" || report.status === "changes_requested");
      return <section key={event.id} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500">{event.name} · {event.year}</p><h2 className="mt-1 text-lg font-semibold">Closeout report</h2></div><span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${report?.status === "approved" ? "bg-emerald-50 text-emerald-800" : report?.status === "submitted" ? "bg-blue-50 text-blue-800" : "bg-slate-100 text-slate-700"}`}>{report?.status?.replaceAll("_", " ") ?? "Not started"}</span></div>
        {report && !canEdit && <div className="mt-4 grid gap-4 sm:grid-cols-2"><p className="text-sm text-slate-700"><b>Attendance:</b> {report.attendance_count ?? "Not recorded"}</p><p className="text-sm text-slate-700"><b>Outcomes:</b> {report.outcomes_summary || "Not recorded"}</p><div><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Achievements</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.achievements || "Not recorded"}</p></div><div><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Lessons and recommendations</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.lessons || "Not recorded"}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.recommendations}</p></div>{report.drive_folder_url && <a className="text-sm font-medium text-teal-800 underline" href={report.drive_folder_url} target="_blank" rel="noreferrer">Open closeout evidence folder</a>}{report.review_note && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Review note: {report.review_note}</p>}</div>}
        {canEdit && <form action={saveCloseoutReport} className="mt-5 grid gap-3 sm:grid-cols-2"><input type="hidden" name="eventId" value={event.id}/><label className="text-xs font-medium">Attendance count<input name="attendance" type="number" min="0" max="10000000" defaultValue={report?.attendance_count ?? ""} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="text-xs font-medium">Outcomes summary<textarea name="outcomes" rows={3} maxLength={12000} defaultValue={report?.outcomes_summary ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Achievements<textarea name="achievements" rows={4} maxLength={12000} defaultValue={report?.achievements ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Lessons learned<textarea name="lessons" rows={4} maxLength={12000} defaultValue={report?.lessons ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Recommendations for the next edition<textarea name="recommendations" rows={4} maxLength={12000} defaultValue={report?.recommendations ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Google Drive evidence folder<input name="driveUrl" type="url" placeholder="https://drive.google.com/drive/folders/..." defaultValue={report?.drive_folder_url ?? ""} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><button className="h-10 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white">Save closeout draft</button></form>}
        {report?.status === "draft" && canManage && <form action={submitCloseoutReport} className="mt-3"><input type="hidden" name="eventId" value={event.id}/><button className="h-9 rounded-lg border border-teal-800 px-4 text-sm font-medium text-teal-900">Submit for review</button></form>}
        {report?.status === "changes_requested" && canManage && <form action={submitCloseoutReport} className="mt-3"><input type="hidden" name="eventId" value={event.id}/><button className="h-9 rounded-lg border border-teal-800 px-4 text-sm font-medium text-teal-900">Resubmit report</button></form>}
        {report?.status === "submitted" && canReview && <form action={reviewCloseoutReport} className="mt-4 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_auto_auto]"><input type="hidden" name="eventId" value={event.id}/><input name="note" maxLength={4000} placeholder="Review note (required for changes)" className="h-9 rounded-lg border border-slate-300 px-3 text-sm"/><button name="decision" value="approved" className="h-9 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white">Approve</button><button name="decision" value="changes_requested" className="h-9 rounded-lg border border-amber-500 px-4 text-sm font-medium text-amber-900">Request changes</button></form>}
        {report?.status === "approved" && canArchive && !event.is_archived && <form action={archiveEvent} className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4"><input type="hidden" name="eventId" value={event.id}/><div className="flex items-start gap-3"><Archive size={18} className="mt-0.5 text-amber-800"/><div className="flex-1"><h3 className="text-sm font-semibold text-amber-950">Archive this event edition</h3><p className="mt-1 text-xs leading-5 text-amber-900">Archival requires the closeout approval, no open incidents, and no pending handovers. It makes event records read only while retaining history.</p><label className="mt-3 flex items-center gap-2 text-xs text-amber-950"><input type="checkbox" name="confirmArchive" value="yes" required/>I understand this event will become read only.</label><button className="mt-3 h-9 rounded-lg bg-amber-900 px-4 text-sm font-medium text-white">Archive event edition</button></div></div></form>}
        {event.is_archived && <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Archived {event.archived_at ? new Date(event.archived_at).toLocaleString() : ""}. Records remain available for historical reference.</p>}
        {!canManage && !report && !event.is_archived && <p className="mt-4 text-sm text-slate-500">An event closeout manager has not created a report yet.</p>}
      </section>;
    })}</div>
    {contributeUnits.length > 0 && <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><FileText size={18} className="text-teal-800"/><h2 className="font-semibold">Lessons from committees and subcommittees</h2></div><p className="mt-1 text-sm text-slate-500">Capture what worked, challenges, and recommendations. Add a Drive document or folder with supporting detail.</p><form action={addEventLesson} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">Unit<select name="unitId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{contributeUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label className="text-xs font-medium">Category<select name="category" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm">{["planning", "communication", "people", "venue", "safety", "programme", "resources", "sponsors", "other"].map((category) => <option key={category}>{category}</option>)}</select></label><label className="text-xs font-medium sm:col-span-2">Title<input name="title" required minLength={3} maxLength={180} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="text-xs font-medium">What worked<textarea name="worked" rows={3} maxLength={6000} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Challenge<textarea name="challenge" rows={3} maxLength={6000} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Recommendation<textarea name="recommendation" rows={3} maxLength={6000} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label><label className="text-xs font-medium">Google Drive evidence<input name="driveUrl" type="url" placeholder="https://docs.google.com/..." className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="text-xs font-medium">Visibility<select name="visibility" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"><option value="unit">Unit members and event leads</option><option value="event">All event members</option></select></label><button className="h-10 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white">Save lesson</button></form>
      <div className="mt-6 divide-y divide-slate-100">{(lessonResult.data ?? []).map((lesson) => <article key={lesson.id} className="py-4"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-xs capitalize text-slate-500">{unitNames.get(lesson.organizational_unit_id) ?? "Unit"} · {lesson.category} · {lesson.visibility === "event" ? "Shared with event" : "Unit"}</p><h3 className="mt-1 font-medium">{lesson.title}</h3></div>{lesson.drive_url && <a href={lesson.drive_url} target="_blank" rel="noreferrer" className="text-xs font-medium text-teal-800 underline">Drive evidence</a>}</div><div className="mt-3 grid gap-3 sm:grid-cols-3">{lesson.what_worked && <p className="whitespace-pre-wrap text-sm leading-5 text-slate-600"><b>Worked:</b> {lesson.what_worked}</p>}{lesson.challenge && <p className="whitespace-pre-wrap text-sm leading-5 text-slate-600"><b>Challenge:</b> {lesson.challenge}</p>}{lesson.recommendation && <p className="whitespace-pre-wrap text-sm leading-5 text-slate-600"><b>Next time:</b> {lesson.recommendation}</p>}</div></article>)}{!lessonResult.data?.length && <p className="py-8 text-center text-sm text-slate-500">No lessons have been recorded yet.</p>}</div>
    </section>}
  </div></main>;
}
