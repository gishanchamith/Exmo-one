"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function saveUnitDriveFolderLink(formData: FormData) {
  const input = z.object({
    unitId: z.string().uuid(),
    url: z.string().trim().max(2000).default("").refine((value) => {
      if (!value) return true;
      try { return new URL(value).hostname === "drive.google.com"; }
      catch { return false; }
    }, "Use a Google Drive folder URL."),
  }).safeParse({ unitId: formData.get("unitId"), url: formData.get("url") ?? "" });
  if (!input.success) throw new Error("Add a valid Google Drive folder link or leave it blank to clear the link.");
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  const { error } = await supabase.rpc("save_unit_drive_folder_link", {
    target_unit: input.data.unitId,
    target_url: input.data.url,
  });
  if (error) throw new Error("Drive folder link could not be saved. Confirm meeting permission and migration status.");
  revalidatePath("/organization");
  revalidatePath("/meetings");
}

export async function createUnit(formData: FormData) {
  const input = z.object({ eventId:z.string().uuid(), parentId:z.string().uuid().optional(), name:z.string().trim().min(2).max(120), unitType:z.enum(["executive","committee","subcommittee","faculty","department","departmental_oc","society","working_group","external","other"]) }).safeParse({
    eventId:formData.get("eventId"), parentId:formData.get("parentId")||undefined, name:formData.get("name"), unitType:formData.get("unitType"),
  });
  if(!input.success) throw new Error("Check organizational unit details and try again.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  if(input.data.parentId){
    const {data:parent}=await supabase.from("organizational_units").select("event_edition_id").eq("id",input.data.parentId).maybeSingle();
    if(!parent||parent.event_edition_id!==input.data.eventId) throw new Error("The parent must belong to the selected event edition.");
  }
  const {error}=await supabase.from("organizational_units").insert({event_edition_id:input.data.eventId,parent_id:input.data.parentId??null,name:input.data.name,unit_type:input.data.unitType});
  if(error) throw new Error("Unit was not created. Check your organization permission and migration status.");
  revalidatePath("/organization");
}

