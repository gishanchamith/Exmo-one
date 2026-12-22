"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const taskInput = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(4000).default(""),
  unitId: z.string().uuid(),
  ownerId: z.string().uuid(),
  dueOn: z.iso.date().optional(),
  priority: z.enum(["low", "normal", "high", "critical"]),
  requiresReview: z.boolean(),
  reviewerId: z.string().uuid().optional(),
}).refine((value) => !value.requiresReview || Boolean(value.reviewerId && value.reviewerId !== value.ownerId), "Choose a different reviewer for tasks that require review.");

export async function createTask(formData: FormData) {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");

  const parsed = taskInput.safeParse({
    title: formData.get("title"), description: formData.get("description") ?? "",
    unitId: formData.get("unitId"), ownerId: formData.get("ownerId"),
    dueOn: formData.get("dueOn") || undefined, priority: formData.get("priority") || "normal",
    requiresReview: formData.get("requiresReview") === "on", reviewerId: formData.get("reviewerId") || undefined,
  });
  if (!parsed.success) throw new Error("Check the task fields and try again.");

  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", parsed.data.unitId).maybeSingle();
  if (!unit) throw new Error("You do not have access to that organizational unit.");
  const { error } = await supabase.from("tasks").insert({
    event_edition_id: unit.event_edition_id,
    organizational_unit_id: parsed.data.unitId,
    title: parsed.data.title,
    description: parsed.data.description,
    owner_id: parsed.data.ownerId,
    created_by: user.id,
    status: "assigned",
    priority: parsed.data.priority,
    due_on: parsed.data.dueOn || null,
    requires_review: parsed.data.requiresReview,
    reviewer_id: parsed.data.requiresReview ? parsed.data.reviewerId : null,
  });
  if (error) throw new Error("Task could not be saved. Check unit access and migration status.");
  revalidatePath("/tasks");
  revalidatePath("/my-tasks");
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath("/departments");
}

export async function completeTask(formData: FormData) {
  const taskId = z.string().uuid().safeParse(formData.get("taskId"));
  if (!taskId.success) throw new Error("Invalid task.");
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");

  const { data: task } = await supabase.from("tasks").select("id,owner_id,status,requires_review").eq("id", taskId.data).maybeSingle();
  if (!task || task.owner_id !== user.id || !(task.status === "approved" || (!task.requires_review && ["assigned", "in_progress"].includes(task.status)))) {
    throw new Error("This task cannot be completed by your account.");
  }
  const { data: saved, error } = await supabase.from("tasks").update({ status: "completed", progress: 100, completed_at: new Date().toISOString() }).eq("id", task.id).eq("status",task.status).select("id").maybeSingle();
  if (error || !saved) throw new Error("Task could not be updated.");
  revalidatePath("/tasks");
  revalidatePath("/my-tasks");
  revalidatePath("/");
  revalidatePath("/projects");
  revalidatePath("/departments");
}

async function updateOwnedTask(taskId: string, status: "in_progress" | "submitted_for_review") {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  const { data: task } = await supabase.from("tasks").select("id,owner_id,status,requires_review,reviewer_id").eq("id", taskId).maybeSingle();
  if (!task || task.owner_id !== user.id) throw new Error("Only the task owner can update this task.");
  if (status === "in_progress" && !["assigned", "changes_requested", "on_hold", "blocked", "reopened"].includes(task.status)) throw new Error("This task cannot be started from its current state.");
  if (status === "submitted_for_review" && (task.status !== "in_progress" || !task.requires_review || !task.reviewer_id)) throw new Error("This task is not ready for review.");
  const { data: saved, error } = await supabase.from("tasks").update({ status }).eq("id", task.id).eq("status",task.status).select("id").maybeSingle();
  if (error || !saved) throw new Error("Task could not be updated.");
  revalidatePath("/tasks");
  revalidatePath("/my-tasks");
}

export async function startTask(formData: FormData) {
  const taskId=z.string().uuid().safeParse(formData.get("taskId"));
  if(!taskId.success) throw new Error("Invalid task.");
  await updateOwnedTask(taskId.data,"in_progress");
}

export async function submitTaskForReview(formData: FormData) {
  const taskId=z.string().uuid().safeParse(formData.get("taskId"));
  if(!taskId.success) throw new Error("Invalid task.");
  await updateOwnedTask(taskId.data,"submitted_for_review");
}

export async function reviewTask(formData: FormData) {
  const input=z.object({taskId:z.string().uuid(),decision:z.enum(["approved","changes_requested"])}).safeParse({taskId:formData.get("taskId"),decision:formData.get("decision")});
  if(!input.success) throw new Error("Invalid review decision.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {data:task}=await supabase.from("tasks").select("id,reviewer_id,status").eq("id",input.data.taskId).maybeSingle();
  if(!task||task.reviewer_id!==user.id||task.status!=="submitted_for_review") throw new Error("This task is not awaiting your review.");
  const {data:saved,error}=await supabase.from("tasks").update({status:input.data.decision}).eq("id",task.id).eq("status","submitted_for_review").select("id").maybeSingle();
  if(error || !saved) throw new Error("Review decision could not be saved.");
  revalidatePath("/tasks");
  revalidatePath("/my-tasks");
}
