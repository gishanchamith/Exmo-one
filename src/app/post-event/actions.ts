"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

async function signedIn() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  return { supabase, user };
}

function refresh() {
  revalidatePath("/post-event");
  revalidatePath("/search");
  revalidatePath("/exports");
  revalidatePath("/");
}

const reportFields = z.object({
  eventId: z.string().uuid(),
  attendance: z.preprocess((value) => value === "" ? null : value, z.coerce.number().int().min(0).max(10000000).nullable()).default(null),
  outcomes: z.string().trim().max(12000).default(""),
  achievements: z.string().trim().max(12000).default(""),
  lessons: z.string().trim().max(12000).default(""),
  recommendations: z.string().trim().max(12000).default(""),
  driveUrl: z.union([z.url().max(2000), z.literal("")]).default(""),
});

export async function saveCloseoutReport(formData: FormData) {
  const parsed = reportFields.safeParse({
    eventId: formData.get("eventId"), attendance: formData.get("attendance") ?? "",
    outcomes: formData.get("outcomes") ?? "", achievements: formData.get("achievements") ?? "",
    lessons: formData.get("lessons") ?? "", recommendations: formData.get("recommendations") ?? "",
    driveUrl: formData.get("driveUrl") ?? "",
  });
  if (!parsed.success) throw new Error("Review the event closeout fields and Google Drive link.");
  if (parsed.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(parsed.data.driveUrl)) {
    throw new Error("Use a Google Drive or Google Docs link for the supporting folder.");
  }
  const { supabase, user } = await signedIn();
  const { data: existing } = await supabase.from("post_event_reports").select("status").eq("event_edition_id", parsed.data.eventId).maybeSingle();
  if (existing?.status === "submitted" || existing?.status === "approved") throw new Error("This report is locked while it is under review or approved.");
  if (existing?.status === "changes_requested") {
    const { error } = await supabase.from("post_event_reports").update({ status: "draft" }).eq("event_edition_id", parsed.data.eventId);
    if (error) throw new Error("Return the report to draft before editing it.");
  }
  const values = {
    attendance_count: parsed.data.attendance,
    outcomes_summary: parsed.data.outcomes,
    achievements: parsed.data.achievements,
    lessons: parsed.data.lessons,
    recommendations: parsed.data.recommendations,
    drive_folder_url: parsed.data.driveUrl || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = existing
    ? await supabase.from("post_event_reports").update(values).eq("event_edition_id", parsed.data.eventId)
    : await supabase.from("post_event_reports").insert({ ...values, event_edition_id: parsed.data.eventId, prepared_by: user.id });
  if (error) throw new Error("Closeout report could not be saved. Check event role permissions and the Phase 5 migration.");
  refresh();
}

export async function submitCloseoutReport(formData: FormData) {
  const eventId = z.string().uuid().safeParse(formData.get("eventId"));
  if (!eventId.success) throw new Error("Invalid event edition.");
  const { supabase } = await signedIn();
  const { data, error } = await supabase.from("post_event_reports").update({ status: "submitted" }).eq("event_edition_id", eventId.data).in("status", ["draft", "changes_requested"]).select("event_edition_id").maybeSingle();
  if (error || !data) throw new Error("Closeout report could not be submitted. Save a draft first.");
  refresh();
}

export async function reviewCloseoutReport(formData: FormData) {
  const input = z.object({ eventId: z.string().uuid(), decision: z.enum(["approved", "changes_requested"]), note: z.string().trim().max(4000).default("") }).safeParse({
    eventId: formData.get("eventId"), decision: formData.get("decision"), note: formData.get("note") ?? "",
  });
  if (!input.success || (input.data.decision === "changes_requested" && input.data.note.length < 3)) throw new Error("Add a short review note when requesting changes.");
  const { supabase, user } = await signedIn();
  const { data, error } = await supabase.from("post_event_reports").update({ status: input.data.decision, review_note: input.data.note, reviewed_by: user.id }).eq("event_edition_id", input.data.eventId).eq("status", "submitted").select("event_edition_id").maybeSingle();
  if (error || !data) throw new Error("The review decision could not be saved.");
  refresh();
}

export async function addEventLesson(formData: FormData) {
  const input = z.object({
    unitId: z.string().uuid(), category: z.enum(["planning", "communication", "people", "venue", "safety", "programme", "resources", "sponsors", "other"]),
    title: z.string().trim().min(3).max(180), worked: z.string().trim().max(6000).default(""),
    challenge: z.string().trim().max(6000).default(""), recommendation: z.string().trim().max(6000).default(""),
    driveUrl: z.union([z.url().max(2000), z.literal("")]).default(""), visibility: z.enum(["unit", "event"]),
  }).safeParse({
    unitId: formData.get("unitId"), category: formData.get("category") || "other", title: formData.get("title"),
    worked: formData.get("worked") ?? "", challenge: formData.get("challenge") ?? "",
    recommendation: formData.get("recommendation") ?? "", driveUrl: formData.get("driveUrl") ?? "",
    visibility: formData.get("visibility") || "unit",
  });
  if (!input.success) throw new Error("Review the lesson details.");
  if (input.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(input.data.driveUrl)) throw new Error("Use a Google Drive or Google Docs link.");
  const { supabase, user } = await signedIn();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("That unit is not available to your account.");
  const { error } = await supabase.from("event_lessons").insert({
    event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, category: input.data.category,
    title: input.data.title, what_worked: input.data.worked, challenge: input.data.challenge,
    recommendation: input.data.recommendation, drive_url: input.data.driveUrl || null,
    visibility: input.data.visibility, created_by: user.id,
  });
  if (error) throw new Error("Lesson could not be saved. Check unit permission and the Phase 5 migration.");
  refresh();
}

export async function archiveEvent(formData: FormData) {
  const input = z.object({ eventId: z.string().uuid(), confirmArchive: z.literal("yes") }).safeParse({ eventId: formData.get("eventId"), confirmArchive: formData.get("confirmArchive") });
  if (!input.success) throw new Error("Confirm the read-only archive action before continuing.");
  const { supabase } = await signedIn();
  const { error } = await supabase.rpc("archive_event", { target_event: input.data.eventId });
  if (error) throw new Error(error.message || "Event could not be archived. Complete the closeout requirements first.");
  refresh();
}
