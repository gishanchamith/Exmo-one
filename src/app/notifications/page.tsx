import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { notificationHref } from "@/lib/notification-links";
import { workspaceTimezone } from "@/lib/workspace-date";
import { InlineWorkForm } from "@/components/inline-work-form";
import { ListPagination } from "@/components/list-pagination";
import { markAllNotificationsRead, markNotificationRead, openNotification } from "./actions";

export const instant = false;
const pageSize = 20;
const timeLabel = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: workspaceTimezone });

export default async function NotificationsPage({ searchParams }: PageProps<"/notifications">) {
  await io();
  const { view: selection, page: pageParam, notice } = await searchParams;
  const view = selection === "all" ? "all" : "unread";
  const page = Math.max(1, Math.min(10000, Number.parseInt(String(pageParam ?? "1"), 10) || 1));
  const from = (page - 1) * pageSize;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let query = supabase.from("notifications").select("id,title,body,href,read_at,created_at").eq("recipient_id", user.id);
  if (view === "unread") query = query.is("read_at", null);
  const [inbox, unread] = await Promise.all([
    query.order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, from + pageSize),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", user.id).is("read_at", null),
  ]);
  const items = (inbox.data ?? []).slice(0, pageSize);

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-4xl">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Notifications</h1><p className="mt-1 text-sm text-slate-500">Task assignments, review decisions, and requests that need your attention.</p></div>
      {(unread.count ?? 0) > 0 && <InlineWorkForm action={markAllNotificationsRead}><button className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-medium disabled:opacity-50"><CheckCheck size={16}/>Mark all read</button></InlineWorkForm>}
    </header>
    <nav aria-label="Notification views" className="mt-5 flex gap-2">
      <Link href="/notifications" aria-current={view === "unread" ? "page" : undefined} className={`rounded-lg px-4 py-2 text-sm ${view === "unread" ? "bg-teal-100 font-medium text-teal-950" : "bg-white"}`}>Unread{unread.count !== null && ` (${unread.count})`}</Link>
      <Link href="/notifications?view=all" aria-current={view === "all" ? "page" : undefined} className={`rounded-lg px-4 py-2 text-sm ${view === "all" ? "bg-teal-100 font-medium text-teal-950" : "bg-white"}`}>All notifications</Link>
    </nav>
    {(inbox.error || unread.error || notice === "unavailable") && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{notice === "unavailable" ? "That notification could not be opened." : "Notifications could not be fully loaded. Refresh to try again."}</p>}
    <section className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
      {!inbox.error && !items.length && <div className="grid justify-items-center px-5 py-14 text-center"><Bell size={28} className="text-slate-400"/><p className="mt-3 text-sm font-medium">{page > 1 ? "No notifications on this page" : view === "unread" ? "You’re all caught up" : "No notifications yet"}</p>{view === "unread" && <Link href="/notifications?view=all" className="mt-2 text-sm font-medium text-teal-800">See notification history</Link>}</div>}
      {items.map(item => <article key={item.id} className={`flex flex-wrap items-start justify-between gap-4 px-5 py-4 ${item.read_at ? "" : "bg-teal-50/50"}`}>
        <div className="min-w-0 flex-1"><p className="font-medium">{item.title}{!item.read_at && <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs text-teal-900">Unread</span>}</p>
          {item.body && <p className="mt-1 break-words text-sm text-slate-600">{item.body}</p>}
          <time dateTime={item.created_at} className="mt-2 block text-xs text-slate-500">{timeLabel.format(new Date(item.created_at))}</time>
        </div>
        <div className="flex flex-wrap items-start gap-3 text-sm">
          {notificationHref(item.href) && <form action={openNotification}><input name="notificationId" type="hidden" value={item.id}/><button className="rounded-lg border border-teal-200 bg-white px-3 py-1.5 font-medium text-teal-900">Open</button></form>}
          {!item.read_at && <InlineWorkForm action={markNotificationRead}><input name="notificationId" type="hidden" value={item.id}/><button className="px-1 py-1.5 text-slate-600 disabled:opacity-50">Mark read</button></InlineWorkForm>}
        </div>
      </article>)}
    </section>
    <ListPagination page={page} hasMore={(inbox.data?.length ?? 0) > pageSize} href={p => `/notifications?view=${view}&page=${p}`} />
  </div></main>;
}
