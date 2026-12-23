"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function getMembershipClient() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  return { supabase, user };
}

function revalidateMembershipViews() {
  for (const path of ["/members", "/organization", "/departments", "/"]) revalidatePath(path);
}

export async function addMember(formData: FormData) {
  const input = z.object({
    unitId: z.string().uuid(),
    email: z.string().trim().email().max(320),
    title: z.string().trim().max(120).default(""),
  }).safeParse({
    unitId: formData.get("unitId"),
    email: formData.get("email"),
    title: formData.get("title") ?? "",
  });
  if (!input.success) throw new Error("Enter the existing EXMO account email, position title, and unit.");
  const { supabase } = await getMembershipClient();
  const { error } = await supabase.rpc("add_member_by_email", {
    target_unit: input.data.unitId,
    target_email: input.data.email,
    target_title: input.data.title || null,
  });
  if (error?.code === "PGRST202") throw new Error("The member assignment migration is missing from Supabase.");
  if (error?.code === "42501") throw new Error("You do not have permission to add members to this unit.");
  if (error?.code === "P0002") throw new Error("No confirmed active EXMO account uses that email, or the unit is unavailable.");
  if (error?.code === "23505") throw new Error("This account already has a membership in that unit.");
  if (error) throw new Error("Membership was not added. Check the email and your unit permission, then try again.");
  revalidateMembershipViews();
}

function membershipFailure(error: { code?: string; message?: string } | null) {
  if (error?.code === "42501") return "You do not have permission to add this member or assign this role in that unit.";
  if (error?.code === "P0002") return "The unit is unavailable, or no confirmed account uses that email.";
  if (error?.code === "23505") return "This account already has a membership in that unit.";
  if (error?.code === "PGRST202") return "The membership provisioning migration is missing from Supabase.";
  return "Membership was not added. Check the unit and your permissions, then try again.";
}

export async function createMemberAccount(formData: FormData) {
  const input = z.object({
    fullName: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(320).transform((email) => email.toLowerCase()),
    unitId: z.string().uuid(),
    title: z.string().trim().max(120).default(""),
    roleSelection: z.string().default(""),
  }).safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    unitId: formData.get("unitId"),
    title: formData.get("title") ?? "",
    roleSelection: formData.get("roleSelection") ?? "",
  });
  if (!input.success) throw new Error("Check the member name, email, unit, role, and title.");

  const { supabase, user: actor } = await getMembershipClient();
  const { data: canManage, error: scopeError } = await supabase.rpc("can_manage_member_unit", { target_unit: input.data.unitId });
  if (scopeError?.code === "PGRST202") throw new Error("The account provisioning migration is missing from Supabase.");
  if (scopeError || canManage !== true) throw new Error("You can create accounts only for your unit and its managed descendants.");

  let roleId: string | null = null;
  if (input.data.roleSelection) {
    const [selectedUnitId, selectedRoleId, ...extra] = input.data.roleSelection.split(":");
    if (extra.length || selectedUnitId !== input.data.unitId || !z.string().uuid().safeParse(selectedRoleId).success) {
      throw new Error("Choose a role that is available for the selected unit.");
    }
    roleId = selectedRoleId;
  }

  const admin = createAdminClient();
  const temporaryPassword = `Exmo!7${randomBytes(32).toString("base64url")}`;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: input.data.email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: { full_name: input.data.fullName },
    app_metadata: { must_change_password: true, exmo_provisioned: true },
  });
  if (createError || !created.user) {
    if (createError?.code === "email_exists" || createError?.status === 422) {
      throw new Error("An account already uses this email. Use the add-existing-account form instead.");
    }
    throw new Error("The account could not be created. Check the Supabase server key and Auth settings.");
  }

  try {
    const { data: membershipId, error: membershipError } = await supabase.rpc("add_member_by_email", {
      target_unit: input.data.unitId,
      target_email: input.data.email,
      target_title: input.data.title || null,
    });
    if (membershipError) throw new Error(membershipFailure(membershipError));

    if (roleId) {
      if (!membershipId) throw new Error("Membership was not returned by Supabase. The account will be removed for safety.");
      const { error: roleError } = await supabase.from("role_assignments").insert({
        membership_id: membershipId,
        role_id: roleId,
        assigned_by: actor.id,
      });
      if (roleError) throw new Error(membershipFailure(roleError));
    }
  } catch (error) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) {
      throw new Error("Account creation reached Supabase, but membership setup failed and automatic cleanup did not finish. Ask the EXMO administrator to remove the unassigned account.");
    }
    throw error instanceof Error ? error : new Error("Membership setup failed; the new account was removed.");
  }

  revalidateMembershipViews();
  return {
    kind: "success" as const,
    message: "Account and membership created. Share this temporary password privately; it will not be emailed.",
    email: input.data.email,
    temporaryPassword,
  };
}

export async function assignRole(formData: FormData) {
  const input = z.object({ membershipId: z.string().uuid(), roleId: z.string().uuid() }).safeParse({
    membershipId: formData.get("membershipId"), roleId: formData.get("roleId"),
  });
  if (!input.success) throw new Error("Choose a membership and an available role.");
  const { supabase, user } = await getMembershipClient();
  const { error } = await supabase.from("role_assignments").insert({
    membership_id: input.data.membershipId,
    role_id: input.data.roleId,
    assigned_by: user.id,
  });
  if (error?.code === "42501") throw new Error("This role is outside your authority or does not match the selected unit.");
  if (error?.code === "23505") throw new Error("This membership already has that role.");
  if (error) throw new Error("Role was not assigned. Check membership and role permissions, then try again.");
  revalidateMembershipViews();
}

export async function removeRole(formData: FormData) {
  const input = z.object({ membershipId: z.string().uuid(), roleId: z.string().uuid() }).safeParse({
    membershipId: formData.get("membershipId"), roleId: formData.get("roleId"),
  });
  if (!input.success) throw new Error("Choose a valid membership role to remove.");
  const { supabase } = await getMembershipClient();
  const { data, error } = await supabase.from("role_assignments").delete()
    .eq("membership_id", input.data.membershipId).eq("role_id", input.data.roleId)
    .select("membership_id").maybeSingle();
  if (error?.code === "42501") throw new Error("You do not have permission to remove this role.");
  if (error) throw new Error("Role could not be removed. Check the role management migration status.");
  if (!data) throw new Error("Role was not removed. It may already be gone or outside your unit scope.");
  revalidateMembershipViews();
}

export async function updateMembership(formData: FormData) {
  const input = z.object({
    membershipId: z.string().uuid(),
    title: z.string().trim().max(120).default(""),
    isActive: z.enum(["true", "false"]),
    endsOn: z.union([z.iso.date(), z.literal("")]).default(""),
  }).safeParse({
    membershipId: formData.get("membershipId"),
    title: formData.get("title") ?? "",
    isActive: formData.get("isActive"),
    endsOn: formData.get("endsOn") ?? "",
  });
  if (!input.success) throw new Error("Check the membership title, status, and end date.");
  const { supabase } = await getMembershipClient();
  const { data: existing, error: lookupError } = await supabase.from("memberships")
    .select("id,starts_at").eq("id", input.data.membershipId).maybeSingle();
  if (lookupError || !existing) throw new Error("Membership not found or outside your management scope.");
  const endsAt = input.data.endsOn ? new Date(`${input.data.endsOn}T23:59:59.999Z`) : null;
  if (endsAt && (Number.isNaN(endsAt.getTime()) || endsAt.getTime() <= new Date(existing.starts_at).getTime())) {
    throw new Error("The end date must be after the membership start date.");
  }
  const { data, error } = await supabase.from("memberships").update({
    title: input.data.title || null,
    is_active: input.data.isActive === "true",
    ends_at: endsAt?.toISOString() ?? null,
  }).eq("id", input.data.membershipId).select("id").maybeSingle();
  if (error?.code === "42501") throw new Error("You do not have permission to update this membership.");
  if (error || !data) throw new Error("Membership changes were not saved. Check that you manage this unit.");
  revalidateMembershipViews();
}
