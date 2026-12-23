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

function refreshOperations() {
  for (const path of ["/operations", "/incidents", "/announcements", "/handovers", "/emergency", "/readiness", "/"]) revalidatePath(path);
}

function localDateTime(value: string, offset: number) {
  const date = new Date(`${value}:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setTime(date.getTime() + offset * 60_000);
  return date.toISOString();
}

export async function reportIncident(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), type: z.enum(["safety", "medical", "security", "facility", "technical", "schedule", "crowd", "weather", "other"]), severity: z.enum(["low", "moderate", "high", "critical"]), title: z.string().trim().min(3).max(180), description: z.string().trim().min(5).max(8000), occurredAt: z.string().min(1).max(32), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0) }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", type: formData.get("type") || "other", severity: formData.get("severity") || "low", title: formData.get("title"), description: formData.get("description"), occurredAt: formData.get("occurredAt"), timezoneOffset: formData.get("timezoneOffset") || "0" });
  if (!input.success) throw new Error("Complete the incident report fields.");
  const occurredAt = localDateTime(input.data.occurredAt, input.data.timezoneOffset);
  if (!occurredAt) throw new Error("Enter a valid incident time.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Responsible unit is unavailable.");
  const { error } = await supabase.from("operational_incidents").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, reported_by: user.id, incident_type: input.data.type, severity: input.data.severity, title: input.data.title, description: input.data.description, occurred_at: occurredAt });
  if (error) throw new Error("Incident could not be reported. Check event membership and Phase 4 migration status.");
  refreshOperations();
}

export async function updateIncident(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["reported", "acknowledged", "in_progress", "escalated", "resolved", "closed"]), severity: z.enum(["low", "moderate", "high", "critical"]), ownerId: z.union([z.string().uuid(), z.literal("")]).default(""), escalationLevel: z.coerce.number().int().min(0).max(5), response: z.string().trim().max(5000).default("") }).safeParse({ id: formData.get("id"), status: formData.get("status"), severity: formData.get("severity"), ownerId: formData.get("ownerId") ?? "", escalationLevel: formData.get("escalationLevel") || "0", response: formData.get("response") ?? "" });
  if (!input.success) throw new Error("Check the incident response details.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("operational_incidents").update({ status: input.data.status, severity: input.data.severity, owner_membership_id: input.data.ownerId || null, escalation_level: input.data.escalationLevel, response_notes: input.data.response, resolved_at: ["resolved", "closed"].includes(input.data.status) ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Incident update was rejected. Check workflow status and operations permission.");
  refreshOperations();
}

export async function addIncidentUpdate(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), message: z.string().trim().min(1).max(5000) }).safeParse({ id: formData.get("id"), message: formData.get("message") });
  if (!input.success) throw new Error("Enter an incident timeline update.");
  const { supabase, user } = await session();
  const { data: incident } = await supabase.from("operational_incidents").select("event_edition_id").eq("id", input.data.id).maybeSingle();
  if (!incident) throw new Error("Incident is unavailable.");
  const { error } = await supabase.from("incident_updates").insert({ event_edition_id: incident.event_edition_id, incident_id: input.data.id, author_id: user.id, update_type: "note", message: input.data.message });
  if (error) throw new Error("Incident update could not be added.");
  refreshOperations();
}

export async function createAnnouncement(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), title: z.string().trim().min(3).max(180), body: z.string().trim().min(1).max(5000), priority: z.enum(["info", "warning", "urgent"]), audience: z.enum(["event", "unit"]), startsAt: z.string().min(1).max(32), expiresAt: z.union([z.string().max(32), z.literal("")]).default(""), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0) }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", title: formData.get("title"), body: formData.get("body"), priority: formData.get("priority") || "info", audience: formData.get("audience") || "unit", startsAt: formData.get("startsAt"), expiresAt: formData.get("expiresAt") ?? "", timezoneOffset: formData.get("timezoneOffset") || "0" });
  if (!input.success) throw new Error("Check the announcement details.");
  const startsAt = localDateTime(input.data.startsAt, input.data.timezoneOffset);
  const expiresAt = input.data.expiresAt ? localDateTime(input.data.expiresAt, input.data.timezoneOffset) : null;
  if (!startsAt || (input.data.expiresAt && !expiresAt) || (expiresAt && expiresAt <= startsAt)) throw new Error("Announcement expiry must be after its start.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Responsible unit is unavailable.");
  const { error } = await supabase.from("operational_announcements").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, title: input.data.title, body: input.data.body, priority: input.data.priority, audience: input.data.audience, starts_at: startsAt, expires_at: expiresAt });
  if (error) throw new Error("Announcement draft could not be saved. Unit managers can publish to their unit; event-wide publication requires an event role.");
  refreshOperations();
}

export async function publishAnnouncement(formData: FormData) {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) throw new Error("Invalid announcement.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("operational_announcements").update({ status: "published", published_by: user.id, published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id.data).eq("status", "draft").select("id").maybeSingle();
  if (error || !updated) throw new Error("Announcement could not be published.");
  refreshOperations();
}

export async function withdrawAnnouncement(formData: FormData) {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) throw new Error("Invalid announcement.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("operational_announcements").update({ status: "withdrawn", updated_at: new Date().toISOString() }).eq("id", id.data).eq("status", "published").select("id").maybeSingle();
  if (error || !updated) throw new Error("Announcement could not be withdrawn.");
  refreshOperations();
}

export async function createHandover(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), outgoingId: z.string().uuid(), incomingId: z.string().uuid(), handoverAt: z.string().min(1).max(32), timezoneOffset: z.coerce.number().int().min(-840).max(840).default(0), incidents: z.string().trim().max(3000).default(""), tasks: z.string().trim().max(3000).default(""), supplies: z.string().trim().max(2000).default(""), notes: z.string().trim().max(4000).default("") }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", outgoingId: formData.get("outgoingId"), incomingId: formData.get("incomingId"), handoverAt: formData.get("handoverAt"), timezoneOffset: formData.get("timezoneOffset") || "0", incidents: formData.get("incidents") ?? "", tasks: formData.get("tasks") ?? "", supplies: formData.get("supplies") ?? "", notes: formData.get("notes") ?? "" });
  if (!input.success || input.data.outgoingId === input.data.incomingId) throw new Error("Choose two different handover members and fill the notes.");
  const handoverAt = localDateTime(input.data.handoverAt, input.data.timezoneOffset);
  if (!handoverAt) throw new Error("Enter a valid handover time.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Responsible unit is unavailable.");
  const { error } = await supabase.from("operations_handovers").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, outgoing_membership_id: input.data.outgoingId, incoming_membership_id: input.data.incomingId, handover_at: handoverAt, open_incidents: input.data.incidents, outstanding_tasks: input.data.tasks, supply_notes: input.data.supplies, general_notes: input.data.notes, created_by: user.id });
  if (error) throw new Error("Shift handover could not be saved. Both members must belong to the unit.");
  refreshOperations();
}

export async function acceptHandover(formData: FormData) {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) throw new Error("Invalid handover.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("operations_handovers").update({ status: "accepted", accepted_by: user.id, accepted_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id.data).eq("status", "pending").select("id").maybeSingle();
  if (error || !updated) throw new Error("Only the incoming handover owner can accept this record.");
  refreshOperations();
}

export async function createEmergencyContact(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), name: z.string().trim().min(2).max(160), responsibility: z.string().trim().min(2).max(180), phone: z.string().trim().min(3).max(60), email: z.union([z.email().max(320), z.literal("")]).default(""), availability: z.string().trim().max(160).default("event hours"), notes: z.string().trim().max(2000).default("") }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", name: formData.get("name"), responsibility: formData.get("responsibility"), phone: formData.get("phone"), email: formData.get("email") ?? "", availability: formData.get("availability") || "event hours", notes: formData.get("notes") ?? "" });
  if (!input.success) throw new Error("Check emergency contact details.");
  const { supabase } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("emergency_contacts").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, name: input.data.name, responsibility: input.data.responsibility, phone: input.data.phone, email: input.data.email, availability: input.data.availability, notes: input.data.notes });
  if (error) throw new Error("Emergency contact could not be saved.");
  refreshOperations();
}

export async function createOfflineFallback(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), title: z.string().trim().min(3).max(180), instructions: z.string().trim().min(1).max(6000), printedLocation: z.string().trim().max(240), status: z.enum(["draft", "active"]) }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", title: formData.get("title"), instructions: formData.get("instructions"), printedLocation: formData.get("printedLocation") ?? "", status: formData.get("status") || "draft" });
  if (!input.success) throw new Error("Check offline fallback instructions.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("offline_fallbacks").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, title: input.data.title, instructions: input.data.instructions, printed_location: input.data.printedLocation, status: input.data.status, updated_by: user.id });
  if (error) throw new Error("Offline fallback could not be saved.");
  refreshOperations();
}

export async function reviewOfflineFallback(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["draft", "active", "retired"]) }).safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid fallback status.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("offline_fallbacks").update({ status: input.data.status, reviewed_by: input.data.status === "active" ? user.id : null, reviewed_at: input.data.status === "active" ? new Date().toISOString() : null, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Fallback instructions could not be updated.");
  refreshOperations();
}

export async function createReadinessCheck(formData: FormData) {
  const input = z.object({ unitId: z.string().uuid(), spaceId: z.union([z.string().uuid(), z.literal("")]).default(""), category: z.enum(["venue", "safety", "technical", "programme", "exhibitors", "volunteers", "communications", "other"]), title: z.string().trim().min(3).max(180), dueAt: z.union([z.iso.date(), z.literal("")]).default(""), notes: z.string().trim().max(3000).default("") }).safeParse({ unitId: formData.get("unitId"), spaceId: formData.get("spaceId") ?? "", category: formData.get("category"), title: formData.get("title"), dueAt: formData.get("dueAt") ?? "", notes: formData.get("notes") ?? "" });
  if (!input.success) throw new Error("Check readiness item details.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("Owning unit is unavailable.");
  const { error } = await supabase.from("event_readiness_checks").insert({ event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, venue_space_id: input.data.spaceId || null, category: input.data.category, title: input.data.title, due_at: input.data.dueAt ? new Date(`${input.data.dueAt}T23:59:00`).toISOString() : null, notes: input.data.notes, updated_by: user.id });
  if (error) throw new Error("Readiness check could not be saved.");
  refreshOperations();
}

export async function updateReadinessCheck(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["not_started", "in_progress", "ready", "blocked", "not_applicable"]), notes: z.string().trim().max(3000).default("") }).safeParse({ id: formData.get("id"), status: formData.get("status"), notes: formData.get("notes") ?? "" });
  if (!input.success) throw new Error("Choose a valid readiness status.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("event_readiness_checks").update({ status: input.data.status, notes: input.data.notes, updated_by: user.id, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !updated) throw new Error("Readiness check could not be updated.");
  refreshOperations();
}
