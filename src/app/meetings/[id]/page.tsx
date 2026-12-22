import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarDays, CheckCircle2, CircleDashed, ExternalLink, MapPin } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { MeetingSummaryContent } from "../meeting-summary-content";
import { MeetingSummaryReader } from "../meeting-summary-reader";
import { addDiscussionItem, addMeetingActionItem, addMeetingDriveLink, updateMeetingActionStatus, updateMeetingCalendarLink, updateMeetingDetails, updateMeetingSummary } from "../actions";

export const instant = false;

export default async function MeetingReportPage({ params }: PageProps<"/meetings/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: baseMeeting } = await supabase.from("committee_meetings")
    .select("id,event_edition_id,organizational_unit_id,title,meeting_type,meeting_at,meeting_timezone,location,summary")
    .eq("id", id).maybeSingle();
  if (!baseMeeting) notFound();
  const [calendarLinkResult, auditResult] = await Promise.all([
    supabase.from("committee_meetings").select("google_calendar_event_url").eq("id", id).maybeSingle(),
    supabase.rpc("get_committee_meeting_audit", { meeting_ids: [id] }),
  ]);
  const calendarLinksReady = !calendarLinkResult.error;
  const meeting = { ...baseMeeting, google_calendar_event_url: calendarLinkResult.data?.google_calendar_event_url ?? null };
  const meetingAudit = auditResult.data?.[0];

  const [unitResult, discussionResult, actionResult, linkResult, ownMembershipResult, unitMembershipResult, eventUnitsResult, directoryResult] = await Promise.all([
    supabase.from("organizational_units").select("name,unit_type").eq("id", meeting.organizational_unit_id).maybeSingle(),
    supabase.from("meeting_discussion_items").select("id,sort_order,topic,discussion,decision")
      .eq("meeting_id", id).order("sort_order").order("created_at"),
    supabase.from("meeting_action_items").select("id,title,description,assigned_membership_id,due_on,status")
      .eq("meeting_id", id).order("created_at"),
    supabase.from("meeting_drive_links").select("id,title,link_type,url,notes,created_at")
      .eq("meeting_id", id).order("created_at", { ascending: false }),
    supabase.from("memberships").select("id,organizational_unit_id,user_id,is_active,ends_at,role_assignments(roles(name,permissions)),organizational_units(unit_type)")
      .eq("user_id", user.id).eq("event_edition_id", meeting.event_edition_id).eq("is_active", true),
    supabase.from("memberships").select("id,user_id,title,is_active,ends_at")
      .eq("organizational_unit_id", meeting.organizational_unit_id).eq("is_active", true).order("title"),
    supabase.from("organizational_units").select("id,parent_id").eq("event_edition_id", meeting.event_edition_id).eq("is_active", true),
    supabase.rpc("get_member_directory", { search_text: null }),
  ]);
  const discussions = discussionResult.data ?? [];
  const actions = actionResult.data ?? [];
  const links = linkResult.data ?? [];
  const now = new Date().toISOString();
  const ownMemberships = (ownMembershipResult.data ?? []).filter((membership) => !membership.ends_at || membership.ends_at > now);
  const today = now.slice(0, 10);
  const unitMemberships = (unitMembershipResult.data ?? []).filter((membership) => !membership.ends_at || membership.ends_at > now);
  const parents = new Map((eventUnitsResult.data ?? []).map((unit) => [unit.id, unit.parent_id]));
  const scopeUnitIds = new Set<string>();
  let currentUnit: string | null | undefined = meeting.organizational_unit_id;
  while (currentUnit && !scopeUnitIds.has(currentUnit)) {
    scopeUnitIds.add(currentUnit);
    currentUnit = parents.get(currentUnit);
  }
  const membershipHasPermission = (membership: (typeof ownMemberships)[number], permission: string) => asRows(membership.role_assignments)
    .some((assignment) => asRows(assignment.roles).some((role) => Array.isArray(role.permissions) && role.permissions.includes(permission)));
  const isEventManager = ownMemberships.some((membership) => asRows(membership.organizational_units)[0]?.unit_type === "executive"
    && membershipHasPermission(membership, "meetings.manage"));
  const managesUnit = ownMemberships.some((membership) => scopeUnitIds.has(membership.organizational_unit_id)
    && membershipHasPermission(membership, "meetings.manage"));
  const canManage = isEventManager || managesUnit;
  const ownMembershipIds = new Set(ownMemberships.map((membership) => membership.id));
  const namesByUserId = new Map(((directoryResult.data ?? []) as { user_id: string; full_name: string | null }[])
    .map((entry) => [entry.user_id, entry.full_name]));
  const membershipLabels = new Map(unitMemberships.map((membership) => [membership.id,
    [namesByUserId.get(membership.user_id), membership.title].filter(Boolean).join(" | ") || `Member ${membership.user_id.slice(0, 8)}`]));
  const openActionCount = actions.filter((item) => item.status !== "done").length;
  const overdueActionCount = actions.filter((item) => item.status !== "done" && item.due_on && item.due_on < today).length;
  const dateTimeFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: meeting.meeting_timezone });
  const createdAtLabel = meetingAudit?.created_at ? dateTimeFormat.format(new Date(meetingAudit.created_at)) : "Time unavailable";
  const updatedAtLabel = meetingAudit?.updated_at ? dateTimeFormat.format(new Date(meetingAudit.updated_at)) : "Time unavailable";
  const updatedAtDiff = meetingAudit?.updated_at && meetingAudit?.created_at
    ? new Date(meetingAudit.updated_at).getTime() - new Date(meetingAudit.created_at).getTime()
    : 0;
  const editorName = meetingAudit?.updated_by
    ? meetingAudit.updated_by_name ?? "Member name unavailable"
    : updatedAtDiff > 0 ? "Editor not recorded" : "Not edited yet";

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-7xl">
    <Link href="/meetings" className="inline-flex items-center gap-1 text-sm text-teal-800"><ArrowLeft size={15}/> Meetings &amp; reports</Link>
    <header className="mt-4 rounded-xl border border-slate-200 bg-white p-6"><div className="flex flex-wrap items-start justify-between gap-4"><div>
      <p className="text-sm text-slate-500">{meetingAudit?.unit_name ?? unitResult.data?.name ?? "Committee"} | {(meetingAudit?.unit_type ?? unitResult.data?.unit_type)?.replaceAll("_", " ") ?? "unit"}</p>
      <h1 className="mt-1 text-2xl font-semibold">{meeting.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><CalendarDays size={14}/>{new Intl.DateTimeFormat("en", { dateStyle: "full", timeStyle: "short", timeZone: meeting.meeting_timezone }).format(new Date(meeting.meeting_at))}</span>
        {meeting.location && <span className="inline-flex items-center gap-1"><MapPin size={14}/>{meeting.location}</span>}<span className="capitalize">{meeting.meeting_type} meeting</span>{meeting.google_calendar_event_url&&<a href={meeting.google_calendar_event_url} target="_blank" rel="noreferrer" className="font-medium text-teal-800">Open Google Calendar event</a>}</p>
      <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-2">
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Created by</span><span className="mt-1 block font-medium text-slate-800">{meetingAudit?.created_by_name ?? "Member name unavailable"}</span><span className="mt-0.5 block text-slate-500">{createdAtLabel}</span></p>
        <p><span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Last edited by</span><span className="mt-1 block font-medium text-slate-800">{editorName}</span><span className="mt-0.5 block text-slate-500">{updatedAtLabel}</span></p>
      </div>
    </div></div></header>

    <section aria-labelledby="meeting-summary-heading" className="mt-5 rounded-2xl border border-teal-100 bg-white p-8 shadow-sm sm:p-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">Primary meeting record</p>
          <h2 id="meeting-summary-heading" className="mt-1 text-2xl font-semibold text-slate-950">Meeting summary</h2>
          <p className="mt-1 text-base text-slate-500">The key discussion, decisions, and outcomes from this meeting.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><MeetingSummaryReader summary={meeting.summary}/>{canManage && <span className="rounded-full bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">Editable by meeting managers</span>}</div>
      </div>
      {canManage ? <form action={updateMeetingSummary} className="mt-5">
        <input type="hidden" name="meetingId" value={id}/>
        <textarea name="summary" maxLength={12000} rows={14} defaultValue={meeting.summary} placeholder="Write a clear summary of what the committee discussed and agreed." aria-label="Meeting summary" className="min-h-[55vh] w-full resize-y rounded-xl border border-slate-300 bg-slate-50 px-5 py-5 text-lg leading-8 text-slate-800 placeholder:text-slate-400 focus:border-teal-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-100"/>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-slate-500">Use blank lines for paragraphs, ## for headings, - for bullets, and **bold** for emphasis.</p><button className="h-10 rounded-lg bg-[#0c3544] px-5 text-sm font-medium text-white hover:bg-[#155064]">Save summary</button></div>
      </form> : meeting.summary.trim() ? <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50/80 px-7 py-8 sm:px-10 sm:py-10"><MeetingSummaryContent summary={meeting.summary}/></div> : <p className="mt-5 rounded-xl bg-slate-50 px-5 py-6 text-lg leading-8 text-slate-500">No summary has been added yet.</p>}
    </section>

    <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
      <div className="space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">Report readiness</h2><p className="mt-1 text-xs text-slate-500">A quick check that the meeting record can support follow-up.</p></div><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">{openActionCount} open | {overdueActionCount} overdue</span></div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[
            ["Summary", meeting.summary.trim() ? "Added" : "Needs summary", Boolean(meeting.summary.trim())],
            ["Discussion", `${discussions.length} topic${discussions.length === 1 ? "" : "s"}`, discussions.length > 0],
            ["Follow-up", actions.length ? `${openActionCount} open | ${actions.length - openActionCount} done` : "No actions yet", actions.length > 0],
          ].map(([label, value, complete]) => <div key={String(label)} className={`rounded-lg p-3 ${complete ? "bg-teal-50" : "bg-slate-50"}`}><p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-xs font-semibold text-slate-800">{value}</p></div>)}</div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Discussion and decisions</h2>
          {discussions.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No topics recorded yet.</p> : <div className="mt-3 divide-y divide-slate-100">{discussions.map((item, index) => <article key={item.id} className="py-4"><p className="text-xs font-medium text-teal-800">Topic {index + 1}</p><h3 className="mt-1 font-semibold">{item.topic}</h3>{item.discussion && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{item.discussion}</p>}{item.decision && <div className="mt-3 rounded-lg bg-teal-50 px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-teal-900">Decision or outcome</p><p className="mt-1 whitespace-pre-wrap text-sm text-teal-950">{item.decision}</p></div>}</article>)}</div>}
          {canManage && <form action={addDiscussionItem} className="mt-4 space-y-3 border-t border-slate-100 pt-4"><input type="hidden" name="meetingId" value={id}/><p className="text-xs font-semibold">Add discussion topic</p><input name="topic" required minLength={2} maxLength={180} placeholder="Topic or agenda item" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/><textarea name="discussion" rows={3} maxLength={6000} placeholder="What was discussed?" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/><textarea name="decision" rows={2} maxLength={4000} placeholder="Decision or outcome, if any" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/><button className="h-9 rounded-lg border border-teal-800 px-4 text-xs font-medium text-teal-900">Add topic</button></form>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Action items</h2>
          {actions.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No follow-up actions recorded.</p> : <div className="mt-3 divide-y divide-slate-100">{actions.map((item) => <article key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-4"><div className="flex items-start gap-2">{item.status === "done" ? <CheckCircle2 size={17} className="mt-0.5 text-teal-700"/> : <CircleDashed size={17} className="mt-0.5 text-slate-400"/>}<div><h3 className="text-sm font-medium">{item.title}</h3>{item.description && <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600">{item.description}</p>}<p className="mt-1 text-[11px] text-slate-500">{item.assigned_membership_id ? `Owner: ${membershipLabels.get(item.assigned_membership_id) ?? "Unit member"}` : "Unassigned"}{item.due_on ? ` | Due ${item.due_on}` : ""}</p></div></div>
            {(canManage || (item.assigned_membership_id && ownMembershipIds.has(item.assigned_membership_id))) && <form action={updateMeetingActionStatus} className="flex items-center gap-2"><input type="hidden" name="meetingId" value={id}/><input type="hidden" name="actionId" value={item.id}/><select name="status" defaultValue={item.status} aria-label={`Status for ${item.title}`} className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs">{["open", "in_progress", "blocked", "done"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}</select><button className="text-xs font-semibold text-teal-800">Save</button></form>}
          </article>)}</div>}
          {canManage && <form action={addMeetingActionItem} className="mt-4 space-y-3 border-t border-slate-100 pt-4"><input type="hidden" name="meetingId" value={id}/><p className="text-xs font-semibold">Add follow-up action</p><input name="title" required minLength={3} maxLength={180} placeholder="Action item" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/><textarea name="description" rows={2} maxLength={4000} placeholder="Details" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/><div className="grid gap-2 sm:grid-cols-2"><select name="membershipId" className="h-10 rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="">Unassigned</option>{unitMemberships.map((membership) => <option key={membership.id} value={membership.id}>{membershipLabels.get(membership.id)}</option>)}</select><input type="date" name="dueOn" aria-label="Action due date" className="h-10 rounded-lg border border-slate-300 px-2 text-xs"/></div><button className="h-9 rounded-lg border border-teal-800 px-4 text-xs font-medium text-teal-900">Add action</button></form>}
        </section>
      </div>

      <aside className="space-y-5">
        {canManage && <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Meeting details</h2><form action={updateMeetingDetails} className="mt-3 space-y-2"><input type="hidden" name="meetingId" value={id}/><label className="block text-xs font-medium text-slate-700">Title<input name="title" required minLength={3} maxLength={160} defaultValue={meeting.title} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"/></label><label className="block text-xs font-medium text-slate-700">Type<select name="meetingType" defaultValue={meeting.meeting_type} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs">{["regular", "special", "planning", "review", "other"].map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</select></label><label className="block text-xs font-medium text-slate-700">Location or call link <span className="font-normal text-slate-400">Optional</span><input name="location" maxLength={240} defaultValue={meeting.location} placeholder="Room or meeting link (optional)" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"/></label><button className="h-9 w-full rounded-lg border border-teal-800 text-xs font-medium text-teal-900">Save meeting details</button></form></section>}
        {canManage&&<section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Google Calendar event <span className="font-normal text-slate-400">Optional</span></h2>{calendarLinksReady?<><p className="mt-1 text-xs leading-5 text-slate-500">Add the EXMO Calendar link if one exists. Leave blank if this meeting has no Calendar event.</p><form action={updateMeetingCalendarLink} className="mt-3 space-y-2"><input type="hidden" name="meetingId" value={id}/><input name="calendarEventUrl" type="url" defaultValue={meeting.google_calendar_event_url??""} maxLength={2000} placeholder="Paste an EXMO Calendar event link (optional)" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"/><button className="h-9 w-full rounded-lg border border-teal-800 text-xs font-medium text-teal-900">Save Calendar link</button></form></>:<p role="status" className="mt-3 text-xs text-amber-800">Apply the Google Workspace links migration to attach Calendar events.</p>}</section>}
        <section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Google Drive materials</h2>
          {links.length === 0 ? <p className="mt-4 text-sm text-slate-500">No related Drive files yet.</p> : <div className="mt-3 divide-y divide-slate-100">{links.map((link) => <a key={link.id} href={link.url} target="_blank" rel="noreferrer" className="flex items-start gap-2 py-3 text-teal-900 hover:text-teal-700"><ExternalLink size={14} className="mt-0.5 shrink-0"/><span><span className="block text-sm font-medium">{link.title}</span><span className="mt-0.5 block text-[10px] capitalize text-slate-500">{link.link_type.replaceAll("_", " ")}</span>{link.notes && <span className="mt-1 block text-xs text-slate-600">{link.notes}</span>}</span></a>)}</div>}
          {canManage && <form action={addMeetingDriveLink} className="mt-4 space-y-2 border-t border-slate-100 pt-4"><input type="hidden" name="meetingId" value={id}/><input name="title" required minLength={2} maxLength={160} placeholder="File or folder title" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"/><select name="linkType" className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="agenda">Agenda</option><option value="minutes">Minutes</option><option value="presentation">Presentation</option><option value="folder">Folder</option><option value="document">Document</option><option value="other">Other</option></select><input name="url" type="url" required placeholder="https://drive.google.com/..." className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"/><textarea name="notes" rows={2} maxLength={1000} placeholder="Optional context" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"/><button className="h-9 w-full rounded-lg border border-teal-800 text-xs font-medium text-teal-900">Add Drive link</button></form>}
        </section>
      </aside>
    </div>
  </div></main>;
}
