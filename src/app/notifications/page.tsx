import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { markAllNotificationsRead, markNotificationRead } from "./actions";

export const instant = false;

export default async function NotificationsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data, error } = await supabase.from("notifications")
    .select("id,title,body,href,read_at,created_at")
    .eq("recipient_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  const notifications = data ?? [];
  const unreadCount = notifications.filter((notification) => !notification.read_at).length;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-4xl">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">Workspace / Updates</p><h1 className="mt-1 text-2xl font-semibold">Notifications</h1><p className="mt-1 text-sm text-slate-500">Personal task assignments, reviews, and workspace updates.</p></div>{unreadCount > 0 && <form action={markAllNotificationsRead}><button className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"><CheckCheck size={16}/> Mark all read</button></form>}</div>
    {error && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Notifications could not be loaded. Check that the foundation migration is applied.</p>}
    <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">{notifications.length === 0 ? <div className="grid justify-items-center px-5 py-16 text-center"><Bell size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">You’re all caught up</p><p className="mt-1 text-xs text-slate-500">New personal updates will appear here.</p></div> : <div className="divide-y divide-slate-100">{notifications.map((notification) => {
      const safeHref = notification.href?.startsWith("/") && !notification.href.startsWith("//") ? notification.href : null;
      return <article key={notification.id} className={`flex gap-3 px-4 py-4 sm:px-5 ${notification.read_at ? "" : "bg-teal-50/50"}`}><span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${notification.read_at ? "bg-slate-200" : "bg-teal-600"}`}></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{notification.title}</p>{notification.body && <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600">{notification.body}</p>}<p className="mt-2 text-xs text-slate-400">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(notification.created_at))}</p></div><div className="flex shrink-0 flex-col items-end gap-2">{safeHref && <Link href={safeHref} className="text-xs font-semibold text-teal-800">Open</Link>}{!notification.read_at && <form action={markNotificationRead}><input type="hidden" name="notificationId" value={notification.id}/><button className="text-xs font-medium text-slate-500">Mark read</button></form>}</div></article>;
    })}</div>}</section>
    <p className="mt-3 text-right text-xs text-slate-400">Showing the latest {notifications.length} notifications.</p>
  </div></main>;
}
