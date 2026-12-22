"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function createMilestone(formData: FormData) {
  const input=z.object({projectId:z.string().uuid(),name:z.string().trim().min(2).max(160),description:z.string().trim().max(4000).default(""),dueOn:z.string().optional(),weight:z.coerce.number().min(0.1).max(100)}).safeParse({projectId:formData.get("projectId"),name:formData.get("name"),description:formData.get("description")??"",dueOn:formData.get("dueOn")||undefined,weight:formData.get("weight")||1});
  if(!input.success) throw new Error("Check milestone details and try again.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {data:project}=await supabase.from("projects").select("event_edition_id").eq("id",input.data.projectId).maybeSingle();
  if(!project) throw new Error("Project is not available to your account.");
  const {error}=await supabase.from("milestones").insert({event_edition_id:project.event_edition_id,project_id:input.data.projectId,name:input.data.name,description:input.data.description,due_on:input.data.dueOn||null,weight:input.data.weight});
  if(error) throw new Error("Milestone was not saved. Check project permission and migration status.");
  revalidatePath(`/projects/${input.data.projectId}`);
  revalidatePath("/projects");
}

export async function completeMilestone(formData: FormData) {
  const input=z.object({milestoneId:z.string().uuid(),projectId:z.string().uuid()}).safeParse({milestoneId:formData.get("milestoneId"),projectId:formData.get("projectId")});
  if(!input.success) throw new Error("Invalid milestone.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {error}=await supabase.from("milestones").update({completed_at:new Date().toISOString()}).eq("id",input.data.milestoneId).eq("project_id",input.data.projectId).is("completed_at",null);
  if(error) throw new Error("Milestone could not be completed.");
  revalidatePath(`/projects/${input.data.projectId}`);
  revalidatePath("/");
}
