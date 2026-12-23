"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

async function session() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  return { supabase, user };
}

function eventPrepPaths(...paths: string[]) {
  for (const path of ["/spaces", "/programme", "/resources", "/exhibitions", "/volunteers", "/sponsors", ...paths]) revalidatePath(path);
}

function volunteerTags(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return [];
  return [...new Set(value.split(",").map((tag) => tag.trim()).filter(Boolean))].slice(0, 24);
}

function localDateTime(value: string, offset: number) {
  const date = new Date(`${value}:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setTime(date.getTime() + offset * 60_000);
  return date.toISOString();
}

export async function createEventSpace(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), parentId: z.union([z.string().uuid(), z.literal("")]).default(""), name: z.string().trim().min(2).max(160), type: z.enum(["venue", "hall", "room", "stage", "zone", "booth_area", "outdoor", "other"]), location: z.string().trim().max(1000).default(""), capacity: z.union([z.coerce.number().int().positive(), z.literal("")]).default("") }).safeParse({ unitId: formData.get("unitId"), parentId: formData.get("parentId") ?? "", name: formData.get("name"), type: formData.get("type"), location: formData.get("location") ?? "", capacity: formData.get("capacity") ?? "" });
  if (!input.success) throw new Error("Check the venue or zone details.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("event_spaces").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, parent_space_id: input.data.parentId || null, name: input.data.name, space_type: input.data.type, location_details: input.data.location, capacity: input.data.capacity || null });
  if (error) throw new Error("Space could not be saved. Check event preparation permission and migration status.");
  eventPrepPaths();
}

export async function createProgrammeSession(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), title: z.string().trim().min(3).max(180), description: z.string().trim().max(6000).default(""), type: z.enum(["opening", "keynote", "session", "workshop", "performance", "ceremony", "break", "other"]), startsAt: z.string().min(1).max(32), endsAt: z.string().min(1).max(32), timezoneName: z.string().trim().min(3).max(80).default("Asia/Colombo"), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0), presenter: z.string().trim().max(240).default(""), driveUrl: z.union([z.string().url().max(2000), z.literal("")]).default("") }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", title: formData.get("title"), description: formData.get("description") ?? "", type: formData.get("type") || "session", startsAt: formData.get("startsAt"), endsAt: formData.get("endsAt"), timezoneName: formData.get("timezoneName") || "Asia/Colombo", timezoneOffset: formData.get("timezoneOffset") || "0", presenter: formData.get("presenter") ?? "", driveUrl: formData.get("driveUrl") ?? "" });
  if (!input.success) throw new Error("Check the programme session details.");
  const startsAt = localDateTime(input.data.startsAt, input.data.timezoneOffset);
  const endsAt = localDateTime(input.data.endsAt, input.data.timezoneOffset);
  if (!startsAt || !endsAt || endsAt <= startsAt) throw new Error("Session end must be after the start.");
  try { new Intl.DateTimeFormat("en", { timeZone: input.data.timezoneName }).format(); } catch { throw new Error("Choose a valid timezone."); }
  if (input.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(input.data.driveUrl)) throw new Error("Programme links must be Google Drive or Docs links.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("programme_sessions").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, title: input.data.title, description: input.data.description, session_type: input.data.type, starts_at: startsAt, ends_at: endsAt, timezone_name: input.data.timezoneName, presenter: input.data.presenter, drive_url: input.data.driveUrl || null, created_by: user.id });
  if (error) throw new Error("Session could not be saved. Check the time and venue for a conflict.");
  eventPrepPaths("/");
}

export async function updateProgrammeSession(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["draft", "confirmed", "live", "completed", "cancelled"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid programme status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("programme_sessions").update({ status: input.data.status, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Programme status could not be updated.");
  eventPrepPaths("/");
}

export async function createResource(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), name: z.string().trim().min(2).max(160), category: z.enum(["av", "furniture", "power", "transport", "signage", "it", "safety", "consumable", "other"]), unitLabel: z.string().trim().max(32).default("unit"), quantity: z.coerce.number().int().min(1).max(100000), location: z.string().trim().max(240).default(""), notes: z.string().trim().max(3000).default("") }).safeParse({ unitId: formData.get("unitId"), name: formData.get("name"), category: formData.get("category"), unitLabel: formData.get("unitLabel") || "unit", quantity: formData.get("quantity"), location: formData.get("location") ?? "", notes: formData.get("notes") ?? "" });
  if (!input.success) throw new Error("Check the inventory record.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("resource_inventory").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, name: input.data.name, category: input.data.category, unit_label: input.data.unitLabel, quantity_total: input.data.quantity, location: input.data.location, notes: input.data.notes });
  if (error) throw new Error("Resource could not be added.");
  eventPrepPaths();
}

export async function createResourceAllocation(formData: FormData) {
  const input = z.object({ resourceId: z.string().uuid(), sessionId: z.union([z.string().uuid(), z.literal("")]).default(""), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), quantity: z.coerce.number().int().min(1).max(100000), startsAt: z.string().min(1).max(32), endsAt: z.string().min(1).max(32), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0), notes: z.string().trim().max(1000).default("") }).safeParse({ resourceId: formData.get("resourceId"), sessionId: formData.get("sessionId") ?? "", spaceId: formData.get("spaceId") ?? "", quantity: formData.get("quantity"), startsAt: formData.get("startsAt"), endsAt: formData.get("endsAt"), timezoneOffset: formData.get("timezoneOffset") || "0", notes: formData.get("notes") ?? "" });
  if (!input.success || (!input.data.sessionId && !input.data.spaceId)) throw new Error("Choose a target and a valid resource allocation window.");
  const startsAt = localDateTime(input.data.startsAt, input.data.timezoneOffset);
  const endsAt = localDateTime(input.data.endsAt, input.data.timezoneOffset);
  if (!startsAt || !endsAt || endsAt <= startsAt) throw new Error("Allocation end must be after its start.");
  const { supabase, user } = await session();
  const { data: resource } = await supabase.from("resource_inventory").select("event_edition_id").eq("id", input.data.resourceId).maybeSingle();
  if (!resource) throw new Error("Resource is unavailable.");
  const { error } = await supabase.from("resource_allocations").insert({ event_edition_id: resource.event_edition_id, resource_item_id: input.data.resourceId, programme_session_id: input.data.sessionId || null, venue_space_id: input.data.spaceId || null, quantity: input.data.quantity, starts_at: startsAt, ends_at: endsAt, notes: input.data.notes, created_by: user.id });
  if (error) throw new Error("Allocation was rejected. Check available quantity and event window.");
  eventPrepPaths();
}

export async function updateResourceAllocation(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["reserved", "issued", "returned", "cancelled"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid allocation status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("resource_allocations").update({ status: input.data.status, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Allocation status could not be updated.");
  eventPrepPaths();
}

export async function createExhibitor(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), organization: z.string().trim().min(2).max(180), contact: z.string().trim().min(2).max(160), email: z.email().max(320), phone: z.string().trim().max(60).default(""), category: z.enum(["education", "technology", "community", "food", "retail", "arts", "other"]), requirements: z.string().trim().max(3000).default(""), accessibility: z.string().trim().max(2000).default(""), safety: z.string().trim().max(2000).default(""), driveUrl: z.union([z.string().url().max(2000), z.literal("")]).default("") }).safeParse({ unitId: formData.get("unitId"), organization: formData.get("organization"), contact: formData.get("contact"), email: formData.get("email"), phone: formData.get("phone") ?? "", category: formData.get("category") || "other", requirements: formData.get("requirements") ?? "", accessibility: formData.get("accessibility") ?? "", safety: formData.get("safety") ?? "", driveUrl: formData.get("driveUrl") ?? "" });
  if (!input.success || (input.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(input.data.driveUrl))) throw new Error("Check exhibitor contact and Google Drive link details.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("exhibitors").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, organization_name: input.data.organization, contact_name: input.data.contact, contact_email: input.data.email, contact_phone: input.data.phone, category: input.data.category, booth_requirements: input.data.requirements, accessibility_needs: input.data.accessibility, safety_notes: input.data.safety, drive_url: input.data.driveUrl || null });
  if (error) throw new Error("Exhibitor application could not be saved.");
  eventPrepPaths();
}

export async function updateExhibitor(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["draft", "submitted", "under_review", "approved", "waitlisted", "rejected", "withdrawn"]), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), boothLabel: z.string().trim().max(80).default("") }).safeParse({ id: formData.get("id"), status: formData.get("status"), spaceId: formData.get("spaceId") ?? "", boothLabel: formData.get("boothLabel") ?? "" });
  if (!input.success) throw new Error("Choose a valid exhibitor status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("exhibitors").update({ application_status: input.data.status, assigned_space_id: input.data.spaceId || null, booth_label: input.data.boothLabel, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Exhibitor status or space could not be updated.");
  eventPrepPaths();
}

export async function addExhibitorReadinessItem(formData: FormData) {
  const input = z.object({ exhibitorId: z.string().uuid(), code: z.string().trim().min(2).max(64), label: z.string().trim().min(2).max(180), dueOn: z.union([z.iso.date(), z.literal("")]).default("") }).safeParse({ exhibitorId: formData.get("exhibitorId"), code: formData.get("code"), label: formData.get("label"), dueOn: formData.get("dueOn") ?? "" });
  if (!input.success) throw new Error("Check the readiness checklist item.");
  const { supabase, user } = await session();
  const { data: exhibitor } = await supabase.from("exhibitors").select("event_edition_id").eq("id", input.data.exhibitorId).maybeSingle();
  if (!exhibitor) throw new Error("Exhibitor application is unavailable.");
  const { error } = await supabase.from("exhibitor_readiness_items").insert({ event_edition_id: exhibitor.event_edition_id, exhibitor_id: input.data.exhibitorId, code: input.data.code, label: input.data.label, due_on: input.data.dueOn || null, updated_by: user.id });
  if (error) throw new Error("Readiness item could not be added.");
  eventPrepPaths();
}

export async function updateExhibitorReadinessItem(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["not_started", "in_progress", "complete", "blocked", "not_applicable"]), notes: z.string().trim().max(2000).default("") }).safeParse({ id: formData.get("id"), status: formData.get("status"), notes: formData.get("notes") ?? "" });
  if (!input.success) throw new Error("Choose a valid readiness status.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("exhibitor_readiness_items").update({ status: input.data.status, notes: input.data.notes, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Readiness item could not be updated.");
  eventPrepPaths();
}

export async function createVolunteerProfile(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), name: z.string().trim().min(2).max(160), email: z.email().max(320), phone: z.string().trim().max(60).default(""), emergency: z.string().trim().max(240).default(""), notes: z.string().trim().max(2000).default(""), skills: z.array(z.string().trim().min(1).max(60)).max(24), interests: z.array(z.string().trim().min(1).max(60)).max(24), availabilityDays: z.array(z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "flexible"])).max(8), availabilityNotes: z.string().trim().max(1200).default(""), onboardingStatus: z.enum(["not_started", "in_progress", "complete", "waived"]).default("not_started"), preferredContactMethod: z.enum(["email", "phone", "whatsapp", "none"]).default("email") }).safeParse({ unitId: formData.get("unitId"), name: formData.get("name"), email: formData.get("email"), phone: formData.get("phone") ?? "", emergency: formData.get("emergency") ?? "", notes: formData.get("notes") ?? "", skills: volunteerTags(formData.get("skills")), interests: volunteerTags(formData.get("interests")), availabilityDays: formData.getAll("availabilityDays").filter((value): value is string => typeof value === "string"), availabilityNotes: formData.get("availabilityNotes") ?? "", onboardingStatus: formData.get("onboardingStatus") || "not_started", preferredContactMethod: formData.get("preferredContactMethod") || "email" });
  if (!input.success) throw new Error("Check volunteer details.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("volunteer_profiles").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, full_name: input.data.name, email: input.data.email.toLowerCase(), phone: input.data.phone, emergency_contact: input.data.emergency, notes: input.data.notes, skills: input.data.skills, interests: input.data.interests, availability_days: input.data.availabilityDays, availability_notes: input.data.availabilityNotes, onboarding_status: input.data.onboardingStatus, preferred_contact_method: input.data.preferredContactMethod });
  if (error) throw new Error("Volunteer profile could not be added.");
  eventPrepPaths();
}

export async function updateVolunteerProfile(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), isActive: z.enum(["true", "false"]), skills: z.array(z.string().trim().min(1).max(60)).max(24), interests: z.array(z.string().trim().min(1).max(60)).max(24), availabilityDays: z.array(z.enum(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "flexible"])).max(8), availabilityNotes: z.string().trim().max(1200).default(""), onboardingStatus: z.enum(["not_started", "in_progress", "complete", "waived"]), preferredContactMethod: z.enum(["email", "phone", "whatsapp", "none"]) }).safeParse({ id: formData.get("id"), isActive: formData.get("isActive"), skills: volunteerTags(formData.get("skills")), interests: volunteerTags(formData.get("interests")), availabilityDays: formData.getAll("availabilityDays").filter((value): value is string => typeof value === "string"), availabilityNotes: formData.get("availabilityNotes") ?? "", onboardingStatus: formData.get("onboardingStatus"), preferredContactMethod: formData.get("preferredContactMethod") });
  if (!input.success) throw new Error("Check the volunteer HR details.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("volunteer_profiles").update({ is_active: input.data.isActive === "true", skills: input.data.skills, interests: input.data.interests, availability_days: input.data.availabilityDays, availability_notes: input.data.availabilityNotes, onboarding_status: input.data.onboardingStatus, preferred_contact_method: input.data.preferredContactMethod, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Volunteer HR details could not be updated.");
  eventPrepPaths("/departments");
}

export async function createVolunteerTrainingRecord(formData: FormData) {
  const input = z.object({
    volunteerId: z.string().uuid(),
    trainingName: z.string().trim().min(3).max(160),
    assignedOn: z.union([z.iso.date(), z.literal("")]).default(""),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
    evidenceUrl: z.string().trim().max(2000).default("").refine((value) => {
      if (!value) return true;
      try { return ["drive.google.com", "docs.google.com"].includes(new URL(value).hostname); }
      catch { return false; }
    }, "Use a Google Drive or Google Docs link."),
    notes: z.string().trim().max(1600).default(""),
  }).safeParse({
    volunteerId: formData.get("volunteerId"), trainingName: formData.get("trainingName"),
    assignedOn: formData.get("assignedOn") ?? "", dueOn: formData.get("dueOn") ?? "",
    evidenceUrl: formData.get("evidenceUrl") ?? "", notes: formData.get("notes") ?? "",
  });
  if (!input.success) throw new Error("Check the training name, dates, and Drive evidence link.");
  const { supabase, user } = await session();
  const { data: volunteer } = await supabase.from("volunteer_profiles").select("event_edition_id").eq("id", input.data.volunteerId).maybeSingle();
  if (!volunteer) throw new Error("Volunteer record is unavailable.");
  const assignedOn = input.data.assignedOn || new Date().toISOString().slice(0, 10);
  if (input.data.dueOn && input.data.dueOn < assignedOn) throw new Error("Training due date cannot be before its assigned date.");
  const { error } = await supabase.from("volunteer_training_records").insert({
    event_edition_id: volunteer.event_edition_id,
    volunteer_profile_id: input.data.volunteerId,
    training_name: input.data.trainingName,
    assigned_on: assignedOn,
    due_on: input.data.dueOn || null,
    evidence_url: input.data.evidenceUrl || null,
    notes: input.data.notes,
    created_by: user.id,
  });
  if (error) throw new Error("Training record could not be created. Check HR permission and migration status.");
  eventPrepPaths("/departments");
}

export async function updateVolunteerTrainingRecord(formData: FormData) {
  const input = z.object({
    id: z.string().uuid(),
    status: z.enum(["assigned", "in_progress", "complete", "waived", "expired"]),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
    completedOn: z.union([z.iso.date(), z.literal("")]).default(""),
    evidenceUrl: z.string().trim().max(2000).default("").refine((value) => {
      if (!value) return true;
      try { return ["drive.google.com", "docs.google.com"].includes(new URL(value).hostname); }
      catch { return false; }
    }, "Use a Google Drive or Google Docs link."),
    notes: z.string().trim().max(1600).default(""),
  }).safeParse({
    id: formData.get("id"), status: formData.get("status"),
    dueOn: formData.get("dueOn") ?? "", completedOn: formData.get("completedOn") ?? "",
    evidenceUrl: formData.get("evidenceUrl") ?? "", notes: formData.get("notes") ?? "",
  });
  if (!input.success) throw new Error("Check the training status, dates, and evidence link.");
  const { supabase } = await session();
  const { data: current } = await supabase.from("volunteer_training_records").select("assigned_on").eq("id", input.data.id).maybeSingle();
  if (!current) throw new Error("Training record is unavailable.");
  if (input.data.dueOn && input.data.dueOn < current.assigned_on) throw new Error("Training due date cannot be before its assigned date.");
  const completedOn = input.data.status === "complete" ? input.data.completedOn || new Date().toISOString().slice(0, 10) : null;
  if (completedOn && completedOn < current.assigned_on) throw new Error("Completion date cannot be before training was assigned.");
  const { data: updated, error } = await supabase.from("volunteer_training_records").update({
    status: input.data.status,
    due_on: input.data.dueOn || null,
    completed_on: completedOn,
    evidence_url: input.data.evidenceUrl || null,
    notes: input.data.notes,
    updated_at: new Date().toISOString(),
  }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Training record could not be updated.");
  eventPrepPaths("/departments");
}

export async function addVolunteerUnitAssignment(formData: FormData) {
  const input = z.object({ volunteerId: z.string().uuid(), unitId: z.string().uuid(), title: z.string().trim().min(2).max(120), startsOn: z.union([z.iso.date(), z.literal("")]).default("") }).safeParse({ volunteerId: formData.get("volunteerId"), unitId: formData.get("unitId"), title: formData.get("title"), startsOn: formData.get("startsOn") ?? "" });
  if (!input.success) throw new Error("Choose a volunteer, unit, and role title.");
  const { supabase, user } = await session();
  const { data: volunteer } = await supabase.from("volunteer_profiles").select("event_edition_id,organizational_unit_id").eq("id", input.data.volunteerId).maybeSingle();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!volunteer || !unit || volunteer.event_edition_id !== unit.event_edition_id || volunteer.organizational_unit_id === input.data.unitId) throw new Error("Choose a different unit in the same event edition.");
  const { error } = await supabase.from("volunteer_unit_assignments").insert({ event_edition_id: unit.event_edition_id, volunteer_profile_id: input.data.volunteerId, organizational_unit_id: input.data.unitId, assignment_title: input.data.title, starts_on: input.data.startsOn || new Date().toISOString().slice(0, 10), status: "active", created_by: user.id });
  if (error) throw new Error("Cross-committee assignment could not be saved. Check HR permission and existing assignments.");
  eventPrepPaths("/departments");
}

export async function updateVolunteerUnitAssignment(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["pending", "active", "ended"]), endsOn: z.union([z.iso.date(), z.literal("")]).default("") }).safeParse({ id: formData.get("id"), status: formData.get("status"), endsOn: formData.get("endsOn") ?? "" });
  if (!input.success) throw new Error("Choose a valid assignment status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("volunteer_unit_assignments").update({ status: input.data.status, ends_on: input.data.status === "ended" ? input.data.endsOn || new Date().toISOString().slice(0, 10) : null, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Volunteer unit assignment could not be updated.");
  eventPrepPaths("/departments");
}

export async function createVolunteerShift(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), title: z.string().trim().min(3).max(160), description: z.string().trim().max(2000).default(""), startsAt: z.string().min(1).max(32), endsAt: z.string().min(1).max(32), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0), capacity: z.coerce.number().int().min(1).max(1000) }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", title: formData.get("title"), description: formData.get("description") ?? "", startsAt: formData.get("startsAt"), endsAt: formData.get("endsAt"), timezoneOffset: formData.get("timezoneOffset") || "0", capacity: formData.get("capacity") });
  if (!input.success) throw new Error("Check the volunteer shift and its time window.");
  const startsAt = localDateTime(input.data.startsAt, input.data.timezoneOffset);
  const endsAt = localDateTime(input.data.endsAt, input.data.timezoneOffset);
  if (!startsAt || !endsAt || endsAt <= startsAt) throw new Error("Shift end must be after its start.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("volunteer_shifts").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, title: input.data.title, description: input.data.description, starts_at: startsAt, ends_at: endsAt, capacity: input.data.capacity });
  if (error) throw new Error("Volunteer shift could not be saved.");
  eventPrepPaths();
}

export async function assignVolunteer(formData: FormData) {
  const input = z.object({ volunteerId: z.string().uuid(), shiftId: z.string().uuid() }).safeParse({ volunteerId: formData.get("volunteerId"), shiftId: formData.get("shiftId") });
  if (!input.success) throw new Error("Choose a volunteer and a shift.");
  const { supabase } = await session();
  const { data: shift } = await supabase.from("volunteer_shifts").select("event_edition_id").eq("id", input.data.shiftId).maybeSingle();
  if (!shift) throw new Error("Shift is unavailable.");
  const { error } = await supabase.from("volunteer_shift_assignments").insert({ event_edition_id: shift.event_edition_id, volunteer_profile_id: input.data.volunteerId, shift_id: input.data.shiftId });
  if (error) throw new Error("Assignment was rejected. Check volunteer availability, shift capacity, and permissions.");
  eventPrepPaths();
}

export async function updateVolunteerAttendance(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["assigned", "confirmed", "checked_in", "completed", "no_show", "cancelled"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid volunteer attendance status.");
  const { supabase } = await session();
  const { data: current } = await supabase.from("volunteer_shift_assignments").select("checked_in_at,checked_out_at").eq("id", input.data.id).maybeSingle();
  if (!current) throw new Error("Volunteer assignment is unavailable.");
  const now = new Date().toISOString();
  const { data: updated, error } = await supabase.from("volunteer_shift_assignments").update({ status: input.data.status, checked_in_at: input.data.status === "checked_in" ? current.checked_in_at ?? now : ["completed"].includes(input.data.status) ? current.checked_in_at ?? now : null, checked_out_at: input.data.status === "completed" ? now : null, updated_at: now }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Attendance could not be updated.");
  eventPrepPaths();
}

export async function createSponsor(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), organization: z.string().trim().min(2).max(180), tier: z.string().trim().min(2).max(80), contact: z.string().trim().max(160).default(""), email: z.union([z.email().max(320), z.literal("")]).default(""), phone: z.string().trim().max(60).default(""), commitment: z.string().trim().max(4000).default(""), driveUrl: z.union([z.string().url().max(2000), z.literal("")]).default("") }).safeParse({ unitId: formData.get("unitId"), organization: formData.get("organization"), tier: formData.get("tier"), contact: formData.get("contact") ?? "", email: formData.get("email") ?? "", phone: formData.get("phone") ?? "", commitment: formData.get("commitment") ?? "", driveUrl: formData.get("driveUrl") ?? "" });
  if (!input.success || (input.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(input.data.driveUrl))) throw new Error("Check sponsor details and use a Google Drive link.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("sponsors").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, organization_name: input.data.organization, tier: input.data.tier, contact_name: input.data.contact, contact_email: input.data.email, contact_phone: input.data.phone, commitment_summary: input.data.commitment, drive_url: input.data.driveUrl || null });
  if (error) throw new Error("Sponsor record could not be saved.");
  eventPrepPaths();
}

export async function updateSponsor(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["prospect", "contacted", "negotiating", "confirmed", "declined", "fulfilled"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid sponsor status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("sponsors").update({ status: input.data.status, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Sponsor status could not be updated.");
  eventPrepPaths();
}

export async function createSponsorDeliverable(formData: FormData) {
  const input = z.object({ sponsorId: z.string().uuid(), title: z.string().trim().min(3).max(180), description: z.string().trim().max(3000).default(""), dueOn: z.union([z.iso.date(), z.literal("")]).default(""), membershipId: z.union([z.string().uuid(), z.literal("")]).default(""), driveUrl: z.union([z.string().url().max(2000), z.literal("")]).default("") }).safeParse({ sponsorId: formData.get("sponsorId"), title: formData.get("title"), description: formData.get("description") ?? "", dueOn: formData.get("dueOn") ?? "", membershipId: formData.get("membershipId") ?? "", driveUrl: formData.get("driveUrl") ?? "" });
  if (!input.success || (input.data.driveUrl && !/^https:\/\/(drive|docs)\.google\.com\//i.test(input.data.driveUrl))) throw new Error("Check the sponsor deliverable details. Drive links must use HTTPS.");
  const { supabase } = await session();
  const { data: sponsor } = await supabase.from("sponsors").select("event_edition_id").eq("id", input.data.sponsorId).maybeSingle();
  if (!sponsor) throw new Error("Sponsor is unavailable.");
  const { error } = await supabase.from("sponsor_deliverables").insert({ event_edition_id: sponsor.event_edition_id, sponsor_id: input.data.sponsorId, title: input.data.title, description: input.data.description, due_on: input.data.dueOn || null, owner_membership_id: input.data.membershipId || null, drive_url: input.data.driveUrl || null });
  if (error) throw new Error("Sponsor deliverable could not be saved.");
  eventPrepPaths();
}

export async function updateSponsorDeliverable(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["planned", "in_progress", "delivered", "missed", "cancelled"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid deliverable status.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("sponsor_deliverables").update({ status: input.data.status, completed_at: input.data.status === "delivered" ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Sponsor deliverable could not be updated.");
  eventPrepPaths();
}
