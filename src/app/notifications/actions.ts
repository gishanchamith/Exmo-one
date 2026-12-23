"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { notificationHref } from "@/lib/notification-links";

export async function markNotificationRead(formData: FormData) {
  const notificationId = z.string().uuid().safeParse(formData.get("notificationId"));
  if (!notificationId.success) throw new Error("Invalid notification.");
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("id", notificationId.data).eq("recipient_id", user.id).is("read_at", null);
  if (error) throw new Error("Notification could not be marked as read.");
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function markAllNotificationsRead() {
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id).is("read_at", null);
  if (error) throw new Error("Notifications could not be marked as read.");
  revalidatePath("/notifications");
  revalidatePath("/");
}

export async function openNotification(formData: FormData) {
  const id = z.uuid().safeParse(formData.get("notificationId"));
  if (!id.success) redirect("/notifications");
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: notification, error } = await supabase.from("notifications").select("href,read_at")
    .eq("id", id.data).eq("recipient_id", user.id).maybeSingle();
  const href = notificationHref(notification?.href ?? null);
  if (error || !notification || !href) redirect("/notifications?notice=unavailable");
  if (!notification.read_at) {
    const { error: updateError } = await supabase.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("id", id.data).eq("recipient_id", user.id).is("read_at", null);
    if (updateError) redirect("/notifications?notice=unavailable");
    revalidatePath("/notifications");
    revalidatePath("/");
  }
  redirect(href);
}
