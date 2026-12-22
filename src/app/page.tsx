import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Bell, CalendarDays, CheckSquare, CircleHelp, FolderKanban, LogOut, Network, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import { mobileLinks, navigationGroups as navGroups, navigationRoutes } from "@/components/workspace-navigation-data";

export const instant = false;

export default async function Home() {
  await io();
  const supabase = await createClient();
  if (!supabase) {
    return <SetupNotice />;
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = new Date().toISOString().slice(0, 10);
  const [profileResult, eventsResult, taskResult, overdueResult, projectResult, notificationResult, meetingsResult, activityResult] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
    supabase.from("event_editions").select("id,name,year,phase", { count: "exact" }).eq("is_archived", false).order("year", { ascending: false }).order("created_at", { ascending: false }).limit(1),
    supabase.from("tasks").select("id", { count: "exact", head: true }).neq("status", "completed").neq("status", "cancelled"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).lt("due_on", today).neq("status", "completed").neq("status", "cancelled"),
    supabase.from("projects").select("id", { count: "exact", head: true }).neq("status", "archived"),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    supabase.from("committee_meetings").select("id,title,meeting_at,meeting_timezone,organizational_unit_id").gte("meeting_at", new Date().toISOString()).order("meeting_at", { ascending: true }).limit(3),
    supabase.from("audit_logs").select("id,entity_type,action,created_at").order("created_at", { ascending: false }).limit(5),
  ]);
  const event = eventsResult.data?.[0];
  const overdue = overdueResult.count ?? 0;
  const activity = activityResult.data ?? [];
  const upcomingMeetings = meetingsResult.data ?? [];
  const meetingUnitIds = [...new Set(upcomingMeetings.map((meeting) => meeting.organizational_unit_id))];
  const meetingUnitsResult = meetingUnitIds.length
    ? await supabase.from("organizational_units").select("id,name").in("id", meetingUnitIds)
    : { data: [], error: null };
  const meetingUnitNames = new Map((meetingUnitsResult.data ?? []).map((unit) => [unit.id, unit.name]));
  const greeting = profileResult.data?.full_name?.split(" ")[0] ?? user.email?.split("@")[0] ?? "there";
  const unavailableSections = [
    eventsResult.error && "event edition",
    taskResult.error && "task totals",
    overdueResult.error && "overdue tasks",
    projectResult.error && "project totals",
    notificationResult.error && "notifications",
    meetingsResult.error && "meetings",
    activityResult.error && "recent activity",
  ].filter((section): section is string => Boolean(section));

  return <div className="min-h-screen lg:flex">
    <aside className="hidden w-[250px] shrink-0 border-r border-slate-200 bg-white px-4 py-5 lg:flex lg:flex-col">
      <Link href="/" className="mb-9 flex items-center gap-3 px-2"><span className="grid size-10 place-items-center rounded-xl bg-[#0c3544] text-xs font-bold text-white">EX</span><span><b className="block text-sm">EXMO One</b><small className="text-[10px] text-slate-500">PEOPLE &amp; COMMITTEES</small></span></Link>
      {navGroups.map(group => <div className="mb-7" key={group.label}><p className="mb-2 px-3 text-[10px] font-semibold tracking-[.16em] text-slate-400">{group.label}</p>{group.items.map(([Icon,label],i) => { const active = group.label === "WORKSPACE" && i === 0; const target = navigationRoutes[label]; const itemClass = `mb-1 flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${active ? "bg-teal-50 font-medium text-teal-900" : target ? "text-slate-600 hover:bg-slate-50" : "text-slate-400"}`; return target ? <Link key={label} href={target} className={itemClass}><Icon size={17}/>{label}</Link> : <span key={label} aria-disabled="true" title="This module is planned but not available yet" className={itemClass}><Icon size={17}/>{label}</span>; })}</div>)}
      <div className="mt-auto rounded-xl bg-[#f2f7f8] p-4"><p className="text-xs font-semibold">Need a hand?</p><p className="mt-1 text-xs leading-5 text-slate-500">Ask your EXMO administrator about access and workspace setup.</p><div className="mt-3 flex items-center gap-2 text-xs font-medium text-teal-800"><CircleHelp size={14}/> Help centre</div></div>
    </aside>
    <main className="min-w-0 flex-1">
      <nav aria-label="Main navigation" className="sticky top-0 z-20 flex gap-2 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 lg:hidden">{mobileLinks.map(([label, href]) => <Link key={href} href={href} className={`shrink-0 rounded-full px-3 py-2 text-xs font-medium ${href === "/" ? "bg-teal-50 text-teal-900" : "text-slate-600 hover:bg-slate-50"}`}>{label}</Link>)}</nav>
      <header className="flex h-[68px] items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
        <div className="flex items-center gap-2 text-sm text-slate-500">Workspace <span>/</span> <span className="font-medium text-slate-800">Executive overview</span></div>
        <div className="flex items-center gap-3"><Link href="/search" aria-label="Search records" title="Search records" className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 sm:block"><Search size={18}/></Link><Link href="/notifications" aria-label={`Notifications, ${notificationResult.count ?? 0} unread`} title="Notifications" className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100"><Bell size={18}/>{(notificationResult.count ?? 0)>0&&<span className="absolute right-1 top-1 size-2 rounded-full bg-orange-500"/>}</Link><span className="hidden h-7 border-l border-slate-200 sm:block"/><span className="grid size-9 place-items-center rounded-full bg-teal-100 text-sm font-semibold text-teal-900">{greeting.slice(0,1).toUpperCase()}</span><span className="hidden text-sm font-medium sm:block">{greeting}</span><form action={signOut}><button title="Sign out" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><LogOut size={17}/></button></form></div>
      </header>
      <div className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-slate-500">{new Intl.DateTimeFormat("en",{weekday:"long",month:"long",day:"numeric",year:"numeric"}).format(new Date())}</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Good day, {greeting}</h1><p className="mt-1 text-sm text-slate-500">Your event workspace at a glance.</p></div></div>
        {unavailableSections.length>0&&<div role="status" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Some dashboard sections could not load: {unavailableSections.join(", ")}. Check the relevant migration and your committee permissions.</div>}
        {!event&&<section className="mt-7 rounded-2xl border border-dashed border-slate-300 bg-white p-8"><div className="grid size-11 place-items-center rounded-xl bg-teal-50 text-teal-900"><Network size={21}/></div><h2 className="mt-4 text-lg font-semibold">Your EXMO workspace is ready for setup</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">No active event edition is available to your account yet. An administrator must apply the database migration, create EXMO ’27, then assign your organization membership. Dashboard totals appear only after real records are entered.</p><Link href="/login" className="mt-5 inline-block text-sm font-semibold text-teal-800">Review account setup →</Link></section>}
        {event&&<><div className="mt-7 rounded-xl border border-slate-200 bg-white px-5 py-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Current event edition</p><p className="mt-1 font-semibold">{event.name} ’{String(event.year).slice(-2)}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium capitalize text-slate-600">{event.phase.replaceAll("_"," ")}</span></div></div>
        <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{([
          { title: "Active projects", value: projectResult.error ? "—" : projectResult.count ?? 0, href: "/projects", detail: "Across your visible event workspace", Icon: FolderKanban },
          { title: "Open tasks", value: taskResult.error ? "—" : taskResult.count ?? 0, href: "/my-tasks", detail: "Tasks not yet completed", Icon: CheckSquare },
          { title: "Overdue tasks", value: overdueResult.error ? "—" : overdue, href: "/my-tasks", detail: "Calculated from due dates", Icon: CalendarDays },
          { title: "Unread notifications", value: notificationResult.error ? "—" : notificationResult.count ?? 0, href: "/notifications", detail: "Requires your attention", Icon: Bell },
        ] as {title:string;value:number|string;href:string;detail:string;Icon:LucideIcon}[]).map(({title,value,href,detail,Icon})=><Link href={href} key={title} className="rounded-xl border border-slate-200 bg-white p-5 transition hover:border-teal-300 hover:shadow-sm"><div className="flex justify-between"><p className="text-sm text-slate-500">{title}</p><Icon size={17} className="text-slate-400"/></div><p className="mt-3 text-3xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></Link>)}</section>
        <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Upcoming committee meetings</h2><p className="mt-1 text-xs text-slate-500">The next meetings visible to your account.</p></div><Link href="/meetings" className="text-xs font-semibold text-teal-800">Meeting register →</Link></div>{meetingsResult.error?<p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Meeting data could not load. Check the committee meetings migration and your access.</p>:upcomingMeetings.length===0?<p className="mt-4 text-sm text-slate-500">No upcoming meetings are scheduled in your visible units.</p>:<div className="mt-3 grid gap-2 md:grid-cols-3">{upcomingMeetings.map((meeting)=><Link href={`/meetings/${meeting.id}`} key={meeting.id} className="rounded-lg border border-slate-200 p-3 hover:border-teal-300"><p className="text-xs text-slate-500">{meetingUnitNames.get(meeting.organizational_unit_id)??"Committee"}</p><p className="mt-1 text-sm font-semibold">{meeting.title}</p><p className="mt-2 text-xs text-teal-900">{new Intl.DateTimeFormat("en",{dateStyle:"medium",timeStyle:"short",timeZone:meeting.meeting_timezone}).format(new Date(meeting.meeting_at))}</p></Link>)}</div>}</section>
        <div className="mt-5 grid gap-5 xl:grid-cols-[1.4fr_1fr]"><section className="min-h-64 rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">My work</h2><Link href="/my-tasks" className="text-xs font-semibold text-teal-800">Open My Tasks →</Link></div><div className="mt-8 grid justify-items-center text-center"><CheckSquare className="text-slate-300" size={28}/><p className="mt-3 text-sm font-medium">{taskResult.error ? "Task totals unavailable" : `${taskResult.count??0} open tasks in your visible scope`}</p><p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">See your assignments and review queue in My Tasks. The task register remains available to managers.</p></div></section><section className="rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Recent activity</h2>{activityResult.error?<p className="mt-4 text-sm text-amber-800">Recent activity could not load for your account.</p>:activity.length===0?<p className="mt-8 text-sm text-slate-500">No activity is available in your scope.</p>:<div className="mt-3 divide-y divide-slate-100">{activity.map(item=><div key={item.id} className="py-3"><p className="text-sm font-medium capitalize">{item.entity_type.replaceAll("_"," ")} {item.action.replaceAll("_"," ")}</p><p className="mt-1 text-xs text-slate-500">{new Intl.DateTimeFormat("en",{dateStyle:"medium",timeStyle:"short"}).format(new Date(item.created_at))}</p></div>)}</div>}</section></div><p className="mt-4 text-right text-[11px] text-slate-400">Metrics use Supabase records visible to your account and update on page load.</p></>}
      </div>
    </main>
  </div>;
}

function SetupNotice() {
  return <main className="grid min-h-screen place-items-center bg-[#f4f7f9] p-6"><section className="max-w-xl rounded-2xl border border-slate-200 bg-white p-8"><p className="text-sm font-semibold text-teal-800">EXMO ONE</p><h1 className="mt-3 text-2xl font-semibold">Connect your Supabase project</h1><p className="mt-3 text-sm leading-6 text-slate-600">Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to <code>.env.local</code>. Then apply the SQL migration in <code>supabase/migrations</code>.</p></section></main>;
}
