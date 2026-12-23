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

export async function createCoordinationRequest(formData: FormData) {
  const input = z.object({
    requestingUnitId: z.string().uuid(), receivingUnitId: z.string().uuid(),
    title: z.string().trim().min(3).max(180), details: z.string().trim().min(5).max(8000),
    deliverable: z.string().trim().max(3000).default(""),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
    priority: z.enum(["low", "normal", "high", "urgent"]),
  }).safeParse({
    requestingUnitId: formData.get("requestingUnitId"), receivingUnitId: formData.get("receivingUnitId"),
    title: formData.get("title"), details: formData.get("details"), deliverable: formData.get("deliverable") ?? "",
    dueOn: formData.get("dueOn") ?? "", priority: formData.get("priority") || "normal",
  });
  if (!input.success || input.data.requestingUnitId === input.data.receivingUnitId) throw new Error("Choose two different units and complete the request details.");
  const { supabase, user } = await session();
  const [requesting, receiving] = await Promise.all([
    supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.requestingUnitId).maybeSingle(),
    supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.receivingUnitId).maybeSingle(),
  ]);
  if (!requesting.data || requesting.data.event_edition_id !== receiving.data?.event_edition_id) throw new Error("Both units must belong to the same event edition.");
  const { data: owner } = await supabase.from("memberships").select("id").eq("user_id", user.id)
    .eq("organizational_unit_id", input.data.requestingUnitId).eq("is_active", true)
    .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`).limit(1).maybeSingle();
  const { error } = await supabase.from("coordination_requests").insert({
    event_edition_id: requesting.data.event_edition_id,
    requesting_unit_id: input.data.requestingUnitId,
    receiving_unit_id: input.data.receivingUnitId,
    title: input.data.title, details: input.data.details,
    required_deliverable: input.data.deliverable,
    requested_due_on: input.data.dueOn || null,
    priority: input.data.priority, status: "submitted",
    requester_id: user.id, requesting_owner_membership_id: owner?.id ?? null,
  });
  if (error) throw new Error("Request could not be submitted. Check requesting-unit management permission.");
  revalidatePath("/requests");
  revalidatePath("/departments");
  revalidatePath("/projects");
  revalidatePath("/notifications");
}

export async function updateCoordinationRequestStatus(formData: FormData) {
  const input = z.object({ requestId: z.string().uuid(), status: z.enum([
    "submitted", "acknowledged", "clarification_required", "accepted", "assigned", "in_progress",
    "submitted_for_acceptance", "completed", "rejected", "cancelled", "escalated",
  ]) }).safeParse({ requestId: formData.get("requestId"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid request status.");
  const { supabase } = await session();
  const { data: saved, error } = await supabase.from("coordination_requests").update({ status: input.data.status, updated_at: new Date().toISOString() }).eq("id", input.data.requestId).select("id").maybeSingle();
  if (error || !saved) throw new Error("That request status change is not allowed for your role or the current workflow state.");
  revalidatePath("/requests");
  revalidatePath(`/requests/${input.data.requestId}`);
  revalidatePath("/departments");
  revalidatePath("/projects");
  revalidatePath("/notifications");
}

export async function addRequestComment(formData: FormData) {
  const input = z.object({ requestId: z.string().uuid(), body: z.string().trim().min(1).max(5000) })
    .safeParse({ requestId: formData.get("requestId"), body: formData.get("body") });
  if (!input.success) throw new Error("Enter a comment.");
  const { supabase, user } = await session();
  const { error } = await supabase.from("request_comments").insert({ request_id: input.data.requestId, author_id: user.id, body: input.data.body });
  if (error) throw new Error("Comment could not be added.");
  revalidatePath(`/requests/${input.data.requestId}`);
}

export async function assignRequestApprover(formData: FormData) {
  const input = z.object({ requestId: z.string().uuid(), membershipId: z.string().uuid() })
    .safeParse({ requestId: formData.get("requestId"), membershipId: formData.get("membershipId") });
  if (!input.success) throw new Error("Choose an approver.");
  const { supabase } = await session();
  const { error } = await supabase.from("request_approvals").insert({ request_id: input.data.requestId, approver_membership_id: input.data.membershipId });
  if (error) throw new Error("Approver could not be assigned. Check the receiving unit's review permission.");
  revalidatePath(`/requests/${input.data.requestId}`);
  revalidatePath("/notifications");
}

export async function decideRequestApproval(formData: FormData) {
  const input = z.object({ approvalId: z.string().uuid(), requestId: z.string().uuid(), status: z.enum(["approved", "rejected", "changes_requested"]), rationale: z.string().trim().max(3000).default("") })
    .safeParse({ approvalId: formData.get("approvalId"), requestId: formData.get("requestId"), status: formData.get("status"), rationale: formData.get("rationale") ?? "" });
  if (!input.success) throw new Error("Choose a decision and enter its rationale.");
  const { supabase, user } = await session();
  const { data: saved, error } = await supabase.from("request_approvals").update({ status: input.data.status, rationale: input.data.rationale, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", input.data.approvalId).eq("request_id", input.data.requestId).eq("status","pending").select("id").maybeSingle();
  if (error || !saved) throw new Error("Approval decision could not be saved. Confirm you are the assigned approver.");
  revalidatePath(`/requests/${input.data.requestId}`);
}

export async function createRiskIssue(formData: FormData) {
  const input = z.object({
    unitId: z.string().uuid(), recordType: z.enum(["risk", "issue"]), title: z.string().trim().min(3).max(180),
    description: z.string().trim().min(5).max(8000), category: z.enum(["operational", "schedule", "people", "safety", "technical", "resource", "external", "other"]),
    probability: z.coerce.number().int().min(1).max(5), impact: z.coerce.number().int().min(1).max(5), severity: z.enum(["low", "medium", "high", "critical"]),
    visibility: z.enum(["unit", "executive"]), mitigation: z.string().trim().max(5000).default(""), contingency: z.string().trim().max(5000).default(""),
    dueOn: z.union([z.iso.date(), z.literal("")]).default(""),
  }).safeParse({
    unitId: formData.get("unitId"), recordType: formData.get("recordType"), title: formData.get("title"), description: formData.get("description"),
    category: formData.get("category") || "operational", probability: formData.get("probability") || "3", impact: formData.get("impact") || "3",
    severity: formData.get("severity") || "medium", visibility: formData.get("visibility") || "unit", mitigation: formData.get("mitigation") ?? "",
    contingency: formData.get("contingency") ?? "", dueOn: formData.get("dueOn") ?? "",
  });
  if (!input.success) throw new Error("Check the risk or issue details and try again.");
  const { supabase, user } = await session();
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", input.data.unitId).maybeSingle();
  if (!unit) throw new Error("You do not have access to that unit.");
  const probability = input.data.recordType === "issue" ? 5 : input.data.probability;
  const score = probability * input.data.impact;
  const severity = score >= 20 ? "critical" : score >= 12 ? "high" : score >= 5 ? "medium" : "low";
  const { error } = await supabase.from("risks_and_issues").insert({
    event_edition_id: unit.event_edition_id, organizational_unit_id: input.data.unitId, record_type: input.data.recordType,
    title: input.data.title, description: input.data.description, category: input.data.category,
    probability, impact: input.data.impact, severity,
    visibility: input.data.visibility, mitigation_plan: input.data.mitigation, contingency_plan: input.data.contingency,
    due_on: input.data.dueOn || null, reported_by: user.id,
  });
  if (error) throw new Error("Risk or issue could not be recorded. Check unit permissions.");
  revalidatePath("/risks");
  revalidatePath("/departments");
  revalidatePath("/");
}

export async function updateRiskIssueStatus(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), status: z.enum(["open", "mitigating", "accepted", "resolved", "closed"]) })
    .safeParse({ id: formData.get("id"), status: formData.get("status") });
  if (!input.success) throw new Error("Choose a valid risk status.");
  const { supabase } = await session();
  const { data: saved, error } = await supabase.from("risks_and_issues").update({ status: input.data.status, resolved_at: ["resolved", "closed"].includes(input.data.status) ? new Date().toISOString() : null, updated_at: new Date().toISOString() }).eq("id", input.data.id).select("id").maybeSingle();
  if (error || !saved) throw new Error("Risk status could not be updated.");
  revalidatePath("/risks");
  revalidatePath("/departments");
}

type DraftSaveResult = { ok: true; id: string } | { ok: false; message: string; existingId?: string };

export async function createWeeklyReport(formData: FormData): Promise<DraftSaveResult> {
  const input = z.object({ unitId: z.string().uuid(), periodStart: z.iso.date(), periodEnd: z.iso.date(), summary: z.string().trim().max(10000).default(""), completed: z.string().trim().max(6000).default(""), blockers: z.string().trim().max(6000).default(""), decisions: z.string().trim().max(6000).default(""), priorities: z.string().trim().max(6000).default("") })
    .safeParse({ unitId: formData.get("unitId"), periodStart: formData.get("periodStart"), periodEnd: formData.get("periodEnd"), summary: formData.get("summary") ?? "", completed: formData.get("completed") ?? "", blockers: formData.get("blockers") ?? "", decisions: formData.get("decisions") ?? "", priorities: formData.get("priorities") ?? "" });
  if (!input.success) return { ok: false, message: "Check the reporting unit, dates, and field lengths." };
  if (input.data.periodEnd < input.data.periodStart) return { ok: false, message: "The end date must be on or after the start date." };
  const supabase = await createClient();
  if (!supabase) return { ok: false, message: "The database connection is unavailable. Please contact your administrator." };
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again in another tab, then retry this draft." };
  const { data: membership, error: membershipError } = await supabase.from("memberships")
    .select("id,event_edition_id")
    .eq("organizational_unit_id", input.data.unitId).eq("user_id", user.id)
    .eq("is_active", true).or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    .limit(1).maybeSingle();
  if (membershipError) return { ok: false, message: "Could not check your membership. Please retry." };
  if (!membership) return { ok: false, message: "You need an active membership in the selected reporting unit." };
  const { data: report, error } = await supabase.from("weekly_reports").insert({
    event_edition_id: membership.event_edition_id, organizational_unit_id: input.data.unitId,
    period_start: input.data.periodStart, period_end: input.data.periodEnd,
    summary: input.data.summary, completed_this_week: input.data.completed, blockers: input.data.blockers,
    decisions_needed: input.data.decisions, priorities_next_week: input.data.priorities,
    submitted_by_membership_id: membership.id,
  }).select("id").single();
  if (error?.code === "23505") {
    const { data: existing } = await supabase.from("weekly_reports").select("id")
      .eq("organizational_unit_id", input.data.unitId).eq("period_start", input.data.periodStart)
      .eq("period_end", input.data.periodEnd).maybeSingle();
    return { ok: false, message: "This unit already has a report for those dates.", existingId: existing?.id };
  }
  if (error?.code === "42501") return { ok: false, message: "Your account cannot create reports for this unit." };
  if (error?.code === "55000") return { ok: false, message: "This event is archived. Its reports are read only." };
  if (error || !report) {
    const reference = crypto.randomUUID();
    console.error("Weekly report insert failed", { reference, code: error?.code });
    return { ok: false, message: `Could not confirm the save. Retry, or give your administrator reference ${reference}.` };
  }
  revalidatePath("/reports");
  revalidatePath("/departments");
  return { ok: true, id: report.id };
}

export async function submitWeeklyReport(formData: FormData) {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) throw new Error("Invalid report.");
  const { supabase } = await session();
  const { data: report } = await supabase.from("weekly_reports").select("id,event_edition_id,organizational_unit_id,period_start,period_end,status").eq("id", id.data).maybeSingle();
  if (!report || report.status !== "draft") throw new Error("Only a visible draft report can be submitted.");
  const today = new Date().toISOString().slice(0, 10);
  const [total, completed, inProgress, blocked, overdue, openRisks, outgoingRequests, incomingRequests] = await Promise.all([
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id).eq("status", "completed"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id).eq("status", "in_progress"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id).eq("status", "blocked"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id).lt("due_on", today).neq("status", "completed").neq("status", "cancelled"),
    supabase.from("risks_and_issues").select("id", { count: "exact", head: true }).eq("organizational_unit_id", report.organizational_unit_id).eq("record_type", "risk").not("status", "in", "(resolved,closed)"),
    supabase.from("coordination_requests").select("id", { count: "exact", head: true }).eq("requesting_unit_id", report.organizational_unit_id).not("status", "in", "(completed,rejected,cancelled)"),
    supabase.from("coordination_requests").select("id", { count: "exact", head: true }).eq("receiving_unit_id", report.organizational_unit_id).not("status", "in", "(completed,rejected,cancelled)"),
  ]);
  const metricSnapshot = {
    generated_at: new Date().toISOString(),
    tasks: { total: total.count ?? 0, completed: completed.count ?? 0, in_progress: inProgress.count ?? 0, blocked: blocked.count ?? 0, overdue: overdue.count ?? 0 },
    open_risks: openRisks.count ?? 0,
    requests: { outgoing_open: outgoingRequests.count ?? 0, incoming_open: incomingRequests.count ?? 0 },
  };
  if ([total, completed, inProgress, blocked, overdue, openRisks, outgoingRequests, incomingRequests].some((result) => result.error)) throw new Error("Could not create the report snapshot. Check that Phase 2 migrations are applied.");
  const { data: updated, error } = await supabase.from("weekly_reports").update({ status: "submitted", submitted_at: new Date().toISOString(), metric_snapshot: metricSnapshot, updated_at: new Date().toISOString() }).eq("id", report.id).eq("status", "draft").select("id").maybeSingle();
  if (error || !updated) throw new Error("Report submission failed. Check your report permission.");
  revalidatePath("/reports");
  revalidatePath(`/reports/${report.id}`);
  revalidatePath("/departments");
  revalidatePath("/projects");
}

export async function updateWeeklyReportDraft(formData: FormData) {
  const input = z.object({
    id: z.string().uuid(), summary: z.string().trim().max(10000).default(""),
    completed: z.string().trim().max(6000).default(""), blockers: z.string().trim().max(6000).default(""),
    decisions: z.string().trim().max(6000).default(""), priorities: z.string().trim().max(6000).default(""),
  }).safeParse({ id: formData.get("id"), summary: formData.get("summary") ?? "", completed: formData.get("completed") ?? "", blockers: formData.get("blockers") ?? "", decisions: formData.get("decisions") ?? "", priorities: formData.get("priorities") ?? "" });
  if (!input.success) throw new Error("Check the report fields and try again.");
  const { supabase } = await session();
  const { data: updated, error } = await supabase.from("weekly_reports").update({ summary: input.data.summary, completed_this_week: input.data.completed, blockers: input.data.blockers, decisions_needed: input.data.decisions, priorities_next_week: input.data.priorities, updated_at: new Date().toISOString() }).eq("id", input.data.id).eq("status", "draft").select("id").maybeSingle();
  if (error || !updated) throw new Error("Draft report could not be updated. Check that you are its author or an authorized unit reviewer.");
  revalidatePath("/reports");
  revalidatePath(`/reports/${input.data.id}`);
}

export async function reviewWeeklyReport(formData: FormData) {
  const input = z.object({ id: z.string().uuid(), note: z.string().trim().max(3000).default("") }).safeParse({ id: formData.get("id"), note: formData.get("note") ?? "" });
  if (!input.success) throw new Error("Invalid review.");
  const { supabase, user } = await session();
  const { data: updated, error } = await supabase.from("weekly_reports").update({ status: "reviewed", reviewed_by: user.id, reviewed_at: new Date().toISOString(), review_note: input.data.note, updated_at: new Date().toISOString() }).eq("id", input.data.id).eq("status", "submitted").select("id").maybeSingle();
  if (error || !updated) throw new Error("Report review could not be saved. Check that you review this unit or are an executive reviewer.");
  revalidatePath("/reports");
  revalidatePath(`/reports/${input.data.id}`);
  revalidatePath("/departments");
}
