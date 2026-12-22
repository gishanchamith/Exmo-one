import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { MeetingList, type MeetingListItem, type MeetingUnitOption } from "./meeting-list";
import { CreateMeetingDialog } from "./create-meeting-dialog";

export const instant = false;

type MeetingAuditRecord = {
  meeting_id: string;
  organizational_unit_id: string;
  unit_name: string;
  unit_type: string;
  created_by: string | null;
  created_by_name: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  created_at: string;
  updated_at: string;
};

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
  const [calendarLinkResult, auditResult, actionResult] = meetingIds.length ? await Promise.all([
    supabase.from("committee_meetings").select("id,google_calendar_event_url").in("id", meetingIds),
    supabase.rpc("get_committee_meeting_audit", { meeting_ids: meetingIds }),
    supabase.from("meeting_action_items").select("meeting_id,status").in("meeting_id", meetingIds),
  ]) : [
    { data: [], error: null },
    { data: [], error: null },
    { data: [], error: null },
  ];
  const calendarLinks = new Map((calendarLinkResult.data ?? []).map((meeting) => [meeting.id, meeting.google_calendar_event_url]));
  const meetingAudits = (auditResult.data ?? []) as MeetingAuditRecord[];
  const auditByMeetingId = new Map(meetingAudits.map((record) => [record.meeting_id, record]));
  const actionCounts = new Map<string, { open: number; done: number }>();
  for (const action of actionResult.data ?? []) {
    const counts = actionCounts.get(action.meeting_id) ?? { open: 0, done: 0 };
    if (action.status === "done") counts.done += 1;
    else counts.open += 1;
    actionCounts.set(action.meeting_id, counts);
  }
  const meetings: MeetingListItem[] = baseMeetings.map((meeting) => ({
    ...meeting,
    unit_name: auditByMeetingId.get(meeting.id)?.unit_name ?? unitById.get(meeting.organizational_unit_id)?.name ?? "Committee",
    created_by_name: auditByMeetingId.get(meeting.id)?.created_by_name ?? null,
    updated_by: auditByMeetingId.get(meeting.id)?.updated_by ?? null,
    updated_by_name: auditByMeetingId.get(meeting.id)?.updated_by_name ?? null,
    created_at: auditByMeetingId.get(meeting.id)?.created_at ?? null,
    updated_at: auditByMeetingId.get(meeting.id)?.updated_at ?? null,
    google_calendar_event_url: calendarLinks.get(meeting.id) ?? null,
    open_action_count: actionCounts.get(meeting.id)?.open ?? 0,
    done_action_count: actionCounts.get(meeting.id)?.done ?? 0,
  }));
  const calendarLinksReady = !calendarLinkResult.error;
  const canManageMeetings = manageableUnits.length > 0;
  const unitOptions: MeetingUnitOption[] = [...new Map(meetings.map((meeting) => {
    const unit = unitById.get(meeting.organizational_unit_id);
    return [meeting.organizational_unit_id, { id: meeting.organizational_unit_id, name: meeting.unit_name, unit_type: auditByMeetingId.get(meeting.id)?.unit_type ?? unit?.unit_type ?? "committee" }];
  })).values()];
  const createMeetingUnits = manageableUnits.map((unit) => ({ id: unit.id, name: unit.name, unit_type: unit.unit_type }));

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-6xl">
      <Link href="/" className="text-sm text-teal-800">← Dashboard</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm text-slate-500">Coordination / Committees</p><h1 className="mt-1 text-2xl font-semibold">Meetings &amp; reports</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">Keep summaries, decisions, owners, and due dates together so every committee can follow through.</p></div>
        {canManageMeetings && <CreateMeetingDialog units={createMeetingUnits} calendarLinksReady={calendarLinksReady}/>}
      </div>

      {meetingResult.error && <div role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Meetings are not available yet. Apply the committee meetings migration in Supabase.</div>}
      {(membershipError || unitResult.error) && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Your committee scope could not load. Check that your active membership and meeting permissions are set up.</div>}
      {!meetingResult.error && (!calendarLinksReady || actionResult.error || auditResult.error) && <div role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Some meeting report features are not available yet. Apply the latest meeting audit and Google Workspace migrations in Supabase.</div>}
      <div className="mt-6"><MeetingList meetings={meetings} unitOptions={unitOptions} page={page} hasNextPage={hasNextPage}/></div>
    </div>
  </main>;
}
