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

export async function addMember(formData: FormData) {
  const input=z.object({unitId:z.string().uuid(),email:z.string().trim().email().max(320),title:z.string().trim().max(120).optional()}).safeParse({unitId:formData.get("unitId"),email:formData.get("email"),title:formData.get("title")||undefined});
  if(!input.success) throw new Error("Enter the existing EXMO account email and choose a unit.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {error}=await supabase.rpc("add_member_by_email",{target_unit:input.data.unitId,target_email:input.data.email,target_title:input.data.title??null});
  if(error?.code==="PGRST202") throw new Error("The member assignment migration is missing from Supabase. Apply the latest member directory migration first.");
  if(error?.code==="42501") throw new Error("Your account does not have permission to add members to this unit.");
  if(error?.code==="P0002") throw new Error("No confirmed active EXMO account uses that email, or the unit is unavailable.");
  if(error?.code==="23505") throw new Error("This account already has a membership in that unit.");
  if(error) throw new Error("Membership was not added. Check the email and your unit permission, then try again.");
  revalidatePath("/organization");
  revalidatePath("/members");
  revalidatePath("/departments");
}

export async function assignRole(formData: FormData) {
  const input=z.object({membershipId:z.string().uuid(),roleId:z.string().uuid()}).safeParse({membershipId:formData.get("membershipId"),roleId:formData.get("roleId")});
  if(!input.success) throw new Error("Choose a membership and role.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {error}=await supabase.from("role_assignments").insert({membership_id:input.data.membershipId,role_id:input.data.roleId,assigned_by:user.id});
  if(error?.code==="42501") throw new Error("This role is outside your authority or does not match the selected unit.");
  if(error?.code==="23505") throw new Error("This membership already has that role.");
  if(error) throw new Error("Role was not assigned. Check the target membership and role migration status.");
  revalidatePath("/organization");
  revalidatePath("/members");
  revalidatePath("/");
  revalidatePath("/departments");
}

export async function removeRole(formData: FormData) {
  const input=z.object({membershipId:z.string().uuid(),roleId:z.string().uuid()}).safeParse({membershipId:formData.get("membershipId"),roleId:formData.get("roleId")});
  if(!input.success) throw new Error("Choose a valid membership role to remove.");
  const supabase=await createClient(); if(!supabase) throw new Error("Supabase is not configured.");
  const {data:{user}}=await supabase.auth.getUser(); if(!user) throw new Error("Sign in is required.");
  const {data,error}=await supabase.from("role_assignments").delete().eq("membership_id",input.data.membershipId).eq("role_id",input.data.roleId).select("membership_id").maybeSingle();
  if(error?.code==="42501") throw new Error("You do not have permission to remove this role.");
  if(error) throw new Error("Role could not be removed. Check the role migration status.");
  if(!data) throw new Error("Role was not removed. The assignment may already be gone or outside your unit scope.");
  revalidatePath("/organization");
  revalidatePath("/members");
  revalidatePath("/");
  revalidatePath("/departments");
}
