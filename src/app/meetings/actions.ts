"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

async function getMeetingClient() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  return { supabase, user };
}

function meetingPath(meetingId: string) {
  return `/meetings/${meetingId}`;
}

export async function createMeeting(formData: FormData) {
  const parsed = z.object({
    unitId: z.string().uuid(),
    title: z.string().trim().min(3).max(160),
    meetingType: z.enum(["regular", "special", "planning", "review", "other"]),
    meetingAt: z.string().min(1).max(80),
    timezoneName: z.string().trim().min(3).max(80).default("Asia/Colombo"),
    timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0),
    location: z.string().trim().max(240).default(""),
    summary: z.string().trim().max(12000).default(""),
    calendarEventUrl: z.string().trim().max(2000).default("").refine((value) => {
      if (!value) return true;
      try { return new URL(value).hostname === "calendar.google.com"; }
      catch { return false; }
    }, "Use a Google Calendar event URL."),
  }).safeParse({
    unitId: formData.get("unitId"), title: formData.get("title"),
    meetingType: formData.get("meetingType") || "regular", meetingAt: formData.get("meetingAt"),
    timezoneName: formData.get("timezoneName") || "Asia/Colombo", timezoneOffset: formData.get("timezoneOffset") || "0",
    location: formData.get("location") ?? "", summary: formData.get("summary") ?? "",
    calendarEventUrl: formData.get("calendarEventUrl") ?? "",
  });
  if (!parsed.success || Number.isNaN(new Date(`${parsed.data.meetingAt}:00Z`).getTime())) {
    throw new Error("Enter a title and a valid meeting date and time.");
  }
  try { new Intl.DateTimeFormat("en", { timeZone: parsed.data.timezoneName }).format(); }
  catch { throw new Error("The meeting timezone is invalid."); }
  const { supabase, user } = await getMeetingClient();
  const { data: unit } = await supabase.from("organizational_units")
    .select("event_edition_id").eq("id", parsed.data.unitId).maybeSingle();
  if (!unit) throw new Error("You do not have access to that organizational unit.");
  const meetingInput = {
    event_edition_id: unit.event_edition_id,
    organizational_unit_id: parsed.data.unitId,
    title: parsed.data.title,
    meeting_type: parsed.data.meetingType,
    meeting_at: new Date(new Date(`${parsed.data.meetingAt}:00Z`).getTime() + parsed.data.timezoneOffset * 60_000).toISOString(),
    meeting_timezone: parsed.data.timezoneName,
    location: parsed.data.location,
    summary: parsed.data.summary,
    created_by: user.id,
    ...(parsed.data.calendarEventUrl ? { google_calendar_event_url: parsed.data.calendarEventUrl } : {}),
  };
  const { data: meeting, error } = await supabase.from("committee_meetings").insert(meetingInput).select("id").single();
  if (error || !meeting) throw new Error("Meeting could not be saved. Check meeting permission and migration status.");
  revalidatePath("/meetings");
  revalidatePath("/");
  redirect(meetingPath(meeting.id));
}

export async function updateMeetingDetails(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(),
    title: z.string().trim().min(3).max(160),
    meetingType: z.enum(["regular", "special", "planning", "review", "other"]),
    location: z.string().trim().max(240).default(""),
  }).safeParse({
    meetingId: formData.get("meetingId"),
    title: formData.get("title"),
    meetingType: formData.get("meetingType"),
    location: formData.get("location") ?? "",
  });
  if (!parsed.success) throw new Error("Check the meeting title, type, and location.");
  const { supabase } = await getMeetingClient();
  const { data, error } = await supabase.from("committee_meetings")
    .update({ title: parsed.data.title, meeting_type: parsed.data.meetingType, location: parsed.data.location, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.meetingId).select("id").maybeSingle();
  if (error || !data) throw new Error("Meeting details could not be saved. Check that you manage this committee.");
  revalidatePath(meetingPath(parsed.data.meetingId));
  revalidatePath("/meetings");
}

export async function updateMeetingCalendarLink(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(),
    calendarEventUrl: z.string().trim().max(2000).default("").refine((value) => {
      if (!value) return true;
      try { return new URL(value).hostname === "calendar.google.com"; }
      catch { return false; }
    }, "Use a Google Calendar event URL."),
  }).safeParse({ meetingId: formData.get("meetingId"), calendarEventUrl: formData.get("calendarEventUrl") ?? "" });
  if (!parsed.success) throw new Error("Add a valid Google Calendar event link or leave it blank to remove the link.");
  const { supabase } = await getMeetingClient();
  const { error } = await supabase.from("committee_meetings")
    .update({ google_calendar_event_url: parsed.data.calendarEventUrl || null, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.meetingId);
  if (error) throw new Error("Google Calendar event link could not be saved.");
  revalidatePath(meetingPath(parsed.data.meetingId));
  revalidatePath("/meetings");
}

export async function updateMeetingSummary(formData: FormData) {
  const parsed = z.object({ meetingId: z.string().uuid(), summary: z.string().trim().max(12000) }).safeParse({
    meetingId: formData.get("meetingId"), summary: formData.get("summary") ?? "",
  });
  if (!parsed.success) throw new Error("Check the meeting summary and try again.");
  const { supabase } = await getMeetingClient();
  const { error } = await supabase.from("committee_meetings")
    .update({ summary: parsed.data.summary, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.meetingId);
  if (error) throw new Error("Meeting summary could not be saved.");
  revalidatePath(meetingPath(parsed.data.meetingId));
}

export async function addDiscussionItem(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(), topic: z.string().trim().min(2).max(180),
    discussion: z.string().trim().max(6000).default(""), decision: z.string().trim().max(4000).default(""),
  }).safeParse({
    meetingId: formData.get("meetingId"), topic: formData.get("topic"),
    discussion: formData.get("discussion") ?? "", decision: formData.get("decision") ?? "",
  });
  if (!parsed.success) throw new Error("Check the topic and try again.");
  const { supabase } = await getMeetingClient();
  const { data: previous } = await supabase.from("meeting_discussion_items")
    .select("sort_order").eq("meeting_id", parsed.data.meetingId)
    .order("sort_order", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("meeting_discussion_items").insert({
    meeting_id: parsed.data.meetingId,
    sort_order: (previous?.sort_order ?? -1) + 1,
    topic: parsed.data.topic,
    discussion: parsed.data.discussion,
    decision: parsed.data.decision,
  });
  if (error) throw new Error("Discussion item could not be saved.");
  revalidatePath(meetingPath(parsed.data.meetingId));
}

export async function recordAttendance(formData: FormData) {
  const parsed = z.string().uuid().safeParse(formData.get("meetingId"));
  if (!parsed.success) throw new Error("Choose a valid meeting.");
  const statuses = new Set(["present", "late", "excused", "absent"]);
  const records = [...formData.entries()].flatMap(([key, value]) => {
    const membershipId = key.startsWith("attendanceStatus:") ? key.slice("attendanceStatus:".length) : "";
    if (!membershipId || typeof value !== "string" || !statuses.has(value)) return [];
    const id = z.string().uuid().safeParse(membershipId);
    return id.success ? [{ meeting_id: parsed.data, membership_id: id.data, attendance_status: value, recorded_at: new Date().toISOString() }] : [];
  });
  if (!records.length) return;
  if (records.length > 500) throw new Error("Attendance updates are limited to 500 members at a time.");
  const { supabase } = await getMeetingClient();
  const { error } = await supabase.from("meeting_attendance").upsert(records, { onConflict: "meeting_id,membership_id" });
  if (error) throw new Error("Attendance could not be saved. Confirm the members belong to this committee.");
  revalidatePath(meetingPath(parsed.data));
}

export async function addMeetingActionItem(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(), title: z.string().trim().min(3).max(180),
    description: z.string().trim().max(4000).default(""),
    membershipId: z.union([z.string().uuid(), z.literal("")]).default(""),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
  }).safeParse({
    meetingId: formData.get("meetingId"), title: formData.get("title"),
    description: formData.get("description") ?? "", membershipId: formData.get("membershipId") ?? "",
    dueOn: formData.get("dueOn") ?? "",
  });
  if (!parsed.success) throw new Error("Check the action item details and try again.");
  const { supabase, user } = await getMeetingClient();
  const { error } = await supabase.from("meeting_action_items").insert({
    meeting_id: parsed.data.meetingId,
    title: parsed.data.title,
    description: parsed.data.description,
    assigned_membership_id: parsed.data.membershipId || null,
    due_on: parsed.data.dueOn || null,
    created_by: user.id,
  });
  if (error) throw new Error("Action item could not be saved. Confirm the assignee belongs to this unit.");
  revalidatePath(meetingPath(parsed.data.meetingId));
  revalidatePath("/meetings");
}

export async function updateMeetingActionStatus(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(), actionId: z.string().uuid(),
    status: z.enum(["open", "in_progress", "done", "blocked"]),
  }).safeParse({ meetingId: formData.get("meetingId"), actionId: formData.get("actionId"), status: formData.get("status") });
  if (!parsed.success) throw new Error("Invalid meeting action status.");
  const { supabase } = await getMeetingClient();
  const { error } = await supabase.from("meeting_action_items").update({
    status: parsed.data.status,
    completed_at: parsed.data.status === "done" ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq("id", parsed.data.actionId).eq("meeting_id", parsed.data.meetingId);
  if (error) throw new Error("Action item could not be updated.");
  revalidatePath(meetingPath(parsed.data.meetingId));
  revalidatePath("/meetings");
}

export async function addMeetingDriveLink(formData: FormData) {
  const parsed = z.object({
    meetingId: z.string().uuid(), title: z.string().trim().min(2).max(160),
    linkType: z.enum(["agenda", "minutes", "presentation", "attendance", "folder", "document", "other"]),
    url: z.string().url().max(2000).refine((value) => {
      try { return ["drive.google.com", "docs.google.com"].includes(new URL(value).hostname); }
      catch { return false; }
    }, "Use a Google Drive or Google Docs link."),
    notes: z.string().trim().max(1000).default(""),
  }).safeParse({
    meetingId: formData.get("meetingId"), title: formData.get("title"),
    linkType: formData.get("linkType") || "document", url: formData.get("url"), notes: formData.get("notes") ?? "",
  });
  if (!parsed.success) throw new Error("Add a title and a valid Google Drive or Docs URL.");
  const { supabase, user } = await getMeetingClient();
  const { error } = await supabase.from("meeting_drive_links").insert({
    meeting_id: parsed.data.meetingId,
    title: parsed.data.title,
    link_type: parsed.data.linkType,
    url: parsed.data.url,
    notes: parsed.data.notes,
    added_by: user.id,
  });
  if (error) throw new Error("Google Drive link could not be saved.");
  revalidatePath(meetingPath(parsed.data.meetingId));
}
