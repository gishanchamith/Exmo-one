import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { BrowserTimezoneFields } from "./browser-timezone-fields";
import { MeetingList, type MeetingListItem, type MeetingUnitOption } from "./meeting-list";
import { createMeeting } from "./actions";

export const instant = false;

function hasPermission(membership: { role_assignments?: unknown }, permission: string) {
  return asRows(membership.role_assignments as { roles?: unknown }[] | { roles?: unknown } | null)
    .some((assignment) => asRows(assignment.roles as { permissions?: unknown }[] | { permissions?: unknown } | null)
      .some((role) => Array.isArray(role.permissions) && role.permissions.includes(permission)));
}

function isDescendantOf(unitId: string, managerIds: Set<string>, parentById: Map<string, string | null>) {
  const visited = new Set<string>();
  let current: string | null | undefined = unitId;
  while (current && !visited.has(current)) {
    if (managerIds.has(current)) return true;
    visited.add(current);
    current = parentById.get(current);
  }
  return false;
}

export default async function MeetingsPage({ searchParams }: PageProps<"/meetings">) {
  await io();
  const params = await searchParams;
  const requestedPage = Number(Array.isArray(params.page) ? params.page[0] : params.page ?? "1");
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1000) : 1;
  const pageSize = 50;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships, error: membershipError } = await supabase.from("memberships")
    .select("id,event_edition_id,organizational_unit_id,user_id,is_active,ends_at,role_assignments(roles(name,permissions)),organizational_units(unit_type)")
    .eq("user_id", user.id).eq("is_active", true);
  const now = new Date().getTime();
  const activeMemberships = (memberships ?? []).filter((membership) => !membership.ends_at || new Date(membership.ends_at).getTime() > now);
  const eventIds = [...new Set(activeMemberships.map((membership) => membership.event_edition_id))];
  const managerUnitIds = new Set(activeMemberships.filter((membership) => hasPermission(membership, "meetings.manage"))
    .map((membership) => membership.organizational_unit_id));
  const executiveManagerEventIds = new Set(activeMemberships.filter((membership) =>
    hasPermission(membership, "meetings.manage") && asRows(membership.organizational_units)
      .some((unit) => unit.unit_type === "executive")
  ).map((membership) => membership.event_edition_id));
  const [unitResult, meetingResult] = await Promise.all([
    eventIds.length
      ? supabase.from("organizational_units").select("id,event_edition_id,name,unit_type,parent_id,is_active").in("event_edition_id", eventIds).eq("is_active", true).order("name")
      : Promise.resolve({ data: [], error: null }),
    supabase.from("committee_meetings")
      .select("id,title,meeting_type,meeting_at,meeting_timezone,location,summary,organizational_unit_id")
      .order("meeting_at", { ascending: false }).order("id", { ascending: false })
      .range((page - 1) * pageSize, (page * pageSize)),
  ]);
  const units = unitResult.data ?? [];
  const fetchedMeetings = meetingResult.data ?? [];
  const hasNextPage = fetchedMeetings.length > pageSize;
  const baseMeetings = fetchedMeetings.slice(0, pageSize);
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const parentById = new Map(units.map((unit) => [unit.id, unit.parent_id]));
  const manageableUnits = units.filter((unit) => executiveManagerEventIds.has(unit.event_edition_id)
    || isDescendantOf(unit.id, managerUnitIds, parentById));
  const meetingIds = baseMeetings.map((meeting) => meeting.id);
  const [calendarLinkResult, actionResult] = meetingIds.length ? await Promise.all([
    supabase.from("committee_meetings").select("id,google_calendar_event_url").in("id", meetingIds),
    supabase.from("meeting_action_items").select("meeting_id,status").in("meeting_id", meetingIds),
  ]) : [
    { data: [], error: null },
    { data: [], error: null },
  ];
  const calendarLinks = new Map((calendarLinkResult.data ?? []).map((meeting) => [meeting.id, meeting.google_calendar_event_url]));
  const actionCounts = new Map<string, { open: number; done: number }>();
  for (const action of actionResult.data ?? []) {
    const counts = actionCounts.get(action.meeting_id) ?? { open: 0, done: 0 };
    if (action.status === "done") counts.done += 1;
    else counts.open += 1;
    actionCounts.set(action.meeting_id, counts);
  }
  const meetings: MeetingListItem[] = baseMeetings.map((meeting) => ({
    ...meeting,
    unit_name: unitById.get(meeting.organizational_unit_id)?.name ?? "Committee",
    google_calendar_event_url: calendarLinks.get(meeting.id) ?? null,
    open_action_count: actionCounts.get(meeting.id)?.open ?? 0,
    done_action_count: actionCounts.get(meeting.id)?.done ?? 0,
  }));
  const calendarLinksReady = !calendarLinkResult.error;
  const canManageMeetings = manageableUnits.length > 0;
  const unitOptions: MeetingUnitOption[] = [...new Set(meetings.map((meeting) => meeting.organizational_unit_id))]
    .flatMap((id) => {
      const unit = unitById.get(id);
      return unit ? [{ id: unit.id, name: unit.name, unit_type: unit.unit_type }] : [];
    });

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-6xl">
      <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-slate-500">Coordination / Committees</p><h1 className="mt-1 text-2xl font-semibold">Meetings &amp; reports</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Keep decisions, attendance, owners, and due dates together so every committee can follow through.</p></div>
      </div>

      {meetingResult.error && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Meetings are not available yet. Apply the committee meetings migration in Supabase.</div>}
      {(membershipError || unitResult.error) && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your committee scope could not load. Check that your active membership and meeting permissions are set up.</div>}
      {!meetingResult.error && (!calendarLinksReady || actionResult.error) && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Some meeting report features are not available yet. Apply the latest meeting and Google Workspace migrations in Supabase.</div>}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <MeetingList meetings={meetings} unitOptions={unitOptions} page={page} hasNextPage={hasNextPage}/>

        <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Users size={17} className="text-teal-800"/><h2 className="font-semibold">Create meeting report</h2></div>
          {!canManageMeetings ? <p className="mt-3 text-sm leading-6 text-slate-500">A meeting management role is required. Committee Heads can create reports for their committee and its subcommittees.</p> :
            <form action={createMeeting} className="mt-4 space-y-3">
              <BrowserTimezoneFields/>
              <label className="block text-xs font-medium text-slate-700">Committee or subcommittee<select name="unitId" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{manageableUnits.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.unit_type.replaceAll("_", " ")}</option>)}</select></label>
              <label className="block text-xs font-medium text-slate-700">Meeting title<input name="title" required minLength={3} maxLength={160} placeholder="Weekly committee meeting" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
              <label className="block text-xs font-medium text-slate-700">Type<select name="meetingType" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="regular">Regular</option><option value="special">Special</option><option value="planning">Planning</option><option value="review">Review</option><option value="other">Other</option></select></label>
              <label className="block text-xs font-medium text-slate-700">Date and time<input type="datetime-local" name="meetingAt" required className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-2 text-sm"/></label>
              <label className="block text-xs font-medium text-slate-700">Location or call link<input name="location" maxLength={240} placeholder="Room or meeting link" className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label>
              {calendarLinksReady && <label className="block text-xs font-medium text-slate-700">Google Calendar event URL <span className="font-normal text-slate-400">optional</span><input name="calendarEventUrl" type="url" maxLength={2000} placeholder="https://calendar.google.com/calendar/event?..." className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/><span className="mt-1 block text-[10px] font-normal text-slate-500">Create the event in the EXMO calendar, then paste its link here.</span></label>}
              <label className="block text-xs font-medium text-slate-700">Meeting summary<textarea name="summary" maxLength={12000} rows={4} placeholder="Briefly summarize the meeting" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"/></label>
              <button className="h-10 w-full rounded-lg bg-[#0c3544] text-sm font-medium text-white hover:bg-[#155064]">Create report</button>
            </form>}
        </section>
      </div>
    </div>
  </main>;
}
