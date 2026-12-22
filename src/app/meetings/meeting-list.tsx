"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, FileText, MapPin, Search } from "lucide-react";

export type MeetingListItem = {
  id: string;
  title: string;
  meeting_type: string;
  meeting_at: string;
  meeting_timezone: string;
  location: string;
  summary: string;
  organizational_unit_id: string;
  unit_name: string;
  created_by_name: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  created_at: string | null;
  updated_at: string | null;
  google_calendar_event_url: string | null;
  open_action_count: number;
  done_action_count: number;
};

export type MeetingUnitOption = { id: string; name: string; unit_type: string };

type Props = { meetings: MeetingListItem[]; unitOptions: MeetingUnitOption[]; page: number; hasNextPage: boolean };

export function MeetingList({ meetings, unitOptions, page, hasNextPage }: Props) {
  const [search, setSearch] = useState("");
  const [unitId, setUnitId] = useState("all");
  const [meetingType, setMeetingType] = useState("all");
  const [period, setPeriod] = useState<"all" | "upcoming" | "past">("all");
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setNow(Date.now()));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const filteredMeetings = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return meetings.filter((meeting) => {
      const matchesSearch = !query || [meeting.title, meeting.summary, meeting.unit_name, meeting.meeting_type]
        .some((value) => value.toLocaleLowerCase().includes(query));
      const matchesUnit = unitId === "all" || meeting.organizational_unit_id === unitId;
      const matchesType = meetingType === "all" || meeting.meeting_type === meetingType;
      const isUpcoming = now === null ? null : new Date(meeting.meeting_at).getTime() >= now;
      const matchesPeriod = period === "all" || isUpcoming === null || (period === "upcoming" ? isUpcoming : !isUpcoming);
      return matchesSearch && matchesUnit && matchesType && matchesPeriod;
    }).sort((a, b) => period === "upcoming"
      && now !== null ? new Date(a.meeting_at).getTime() - new Date(b.meeting_at).getTime()
      : new Date(b.meeting_at).getTime() - new Date(a.meeting_at).getTime());
  }, [meetings, meetingType, now, period, search, unitId]);

  const upcomingCount = now === null ? null : meetings.filter((meeting) => new Date(meeting.meeting_at).getTime() >= now).length;
  const openActions = meetings.reduce((count, meeting) => count + meeting.open_action_count, 0);

  return <section className="rounded-xl border border-slate-200 bg-white p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="font-semibold">Committee meeting history</h2><p className="mt-1 text-xs text-slate-500">Search reports and check what still needs follow-up.</p></div>
      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{filteredMeetings.length} shown</span>
    </div>

    <div className="mt-4 grid gap-2 sm:grid-cols-3">
      <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Reports in view</p><p className="mt-1 text-lg font-semibold">{meetings.length}</p></div>
      <div className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">Upcoming meetings</p><p className="mt-1 text-lg font-semibold">{upcomingCount ?? "—"}</p></div>
      <div className="rounded-lg bg-amber-50 p-3"><p className="text-[10px] font-medium uppercase tracking-wide text-amber-800">Open follow-ups</p><p className="mt-1 text-lg font-semibold text-amber-950">{openActions}</p></div>
    </div>

    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <label className="relative block"><span className="sr-only">Search meetings</span><Search size={15} className="pointer-events-none absolute left-3 top-3 text-slate-400"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, unit, summary" className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs"/></label>
      <label><span className="sr-only">Committee</span><select value={unitId} onChange={(event) => setUnitId(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="all">All committees</option>{unitOptions.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label>
      <label><span className="sr-only">Meeting type</span><select value={meetingType} onChange={(event) => setMeetingType(event.target.value)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="all">All meeting types</option>{["regular", "special", "planning", "review", "other"].map((type) => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</select></label>
      <label><span className="sr-only">Meeting date range</span><select value={period} onChange={(event) => setPeriod(event.target.value as typeof period)} className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"><option value="all">All dates</option><option value="upcoming">Upcoming</option><option value="past">Past</option></select></label>
    </div>

    {meetings.length === 0 ? <div className="grid justify-items-center py-14 text-center"><CalendarDays size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No meeting reports yet</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">Create a report for a committee or subcommittee you manage. Record decisions, owners, and due dates to make follow-up visible.</p></div> : filteredMeetings.length === 0 ? <p className="mt-5 rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">No meetings match these filters.</p> :
      <div className="mt-3 divide-y divide-slate-100">{filteredMeetings.map((meeting) => {
        const date = new Date(meeting.meeting_at);
        const isUpcoming = now !== null && date.getTime() >= now;
        return <article key={meeting.id} className="py-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-medium capitalize text-teal-800">{meeting.unit_name} · {meeting.meeting_type.replaceAll("_", " ")}</p>
            <h3 className="mt-1 font-semibold"><Link className="hover:text-teal-800" href={`/meetings/${meeting.id}`}>{meeting.title}</Link></h3></div>
            <time className="text-xs text-slate-500">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: meeting.meeting_timezone }).format(date)}</time></div>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500"><span>Created by <span className="font-medium text-slate-700">{meeting.created_by_name ?? "Member name unavailable"}</span></span><span>Last edited by <span className="font-medium text-slate-700">{meeting.updated_by ? meeting.updated_by_name ?? "Member name unavailable" : meeting.created_at && meeting.updated_at && new Date(meeting.updated_at).getTime() > new Date(meeting.created_at).getTime() ? "Editor not recorded" : "Not edited yet"}</span></span></p>
          {meeting.summary && <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{meeting.summary}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
            {meeting.location && <span className="flex items-center gap-1"><MapPin size={13}/>{meeting.location}</span>}
            <span className="flex items-center gap-1"><FileText size={13}/>{meeting.open_action_count ? `${meeting.open_action_count} open action${meeting.open_action_count === 1 ? "" : "s"}` : "No open actions"}{meeting.done_action_count ? ` · ${meeting.done_action_count} done` : ""}</span>
            {now !== null && <span className={`rounded-full px-2 py-1 text-[10px] ${isUpcoming ? "bg-sky-50 text-sky-800" : "bg-slate-100 text-slate-600"}`}>{isUpcoming ? "Upcoming" : "Past"}</span>}
            {meeting.google_calendar_event_url && <a href={meeting.google_calendar_event_url} target="_blank" rel="noreferrer" className="text-teal-800 hover:underline">Open Calendar event</a>}
          </div>
        </article>;
      })}</div>}
    {(page > 1 || hasNextPage) && <nav aria-label="Meeting history pages" className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4"><Link aria-disabled={page === 1} href={page > 1 ? `/meetings?page=${page - 1}` : "/meetings"} className={`rounded-lg border px-3 py-2 text-xs ${page > 1 ? "border-slate-300 text-slate-700" : "pointer-events-none border-slate-100 text-slate-300"}`}>Newer reports</Link><span className="text-xs text-slate-500">Page {page} · 50 reports per page</span><Link aria-disabled={!hasNextPage} href={`/meetings?page=${page + 1}`} className={`rounded-lg border px-3 py-2 text-xs ${hasNextPage ? "border-slate-300 text-slate-700" : "pointer-events-none border-slate-100 text-slate-300"}`}>Older reports</Link></nav>}
  </section>;
}
