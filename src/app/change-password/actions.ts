"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function changeTemporaryPassword(formData: FormData) {
  const input = z.object({
    password: z.string().min(12).max(128),
    confirmPassword: z.string().min(12).max(128),
  }).safeParse({ password: formData.get("password"), confirmPassword: formData.get("confirmPassword") });
  if (!input.success || input.data.password !== input.data.confirmPassword) {
    redirect("/change-password?error=Use%20matching%20passwords%20with%20at%20least%2012%20characters");
  }

  const supabase = await createClient();
  if (!supabase) redirect("/login?error=Supabase%20is%20not%20configured");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: claimsResult } = await supabase.auth.getClaims();
  const claims = claimsResult?.claims;
  const appMetadata = claims?.app_metadata;
  if (!appMetadata || typeof appMetadata !== "object" || (appMetadata as Record<string, unknown>).must_change_password !== true) {
    redirect("/");
  }

  const { error } = await supabase.auth.updateUser({ password: input.data.password });
  if (error) redirect("/change-password?error=Password%20could%20not%20be%20updated.%20Try%20another%20password");

  try {
    const admin = createAdminClient();
    const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, must_change_password: false },
    });
    if (metadataError) redirect("/change-password?error=Password%20changed%2C%20but%20setup%20could%20not%20be%20completed.%20Contact%20your%20EXMO%20administrator");
  } catch {
    redirect("/change-password?error=Password%20changed%2C%20but%20setup%20could%20not%20be%20completed.%20Contact%20your%20EXMO%20administrator");
  }

  await supabase.auth.signOut();
  redirect("/login?notice=Password%20updated.%20Sign%20in%20again%20with%20your%20new%20password");
}
