import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Search as SearchIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearchQuery } from "@/lib/csv.mjs";

export const instant = false;

type SearchItem = { id: string; title: string; detail: string; href: string; group: string; updatedAt: string };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const query = sanitizeSearchQuery(q);
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let items: SearchItem[] = [];
  let missingModules = false;
  if (query.length >= 2) {
    const pattern = `%${query}%`;
    const [projects, tasks, meetings, requests, risks, incidents, sessions] = await Promise.all([
      supabase.from("projects").select("id,name,status,updated_at").ilike("name", pattern).order("updated_at", { ascending: false }).limit(20),
      supabase.from("tasks").select("id,title,status,updated_at").ilike("title", pattern).order("updated_at", { ascending: false }).limit(20),
      supabase.from("committee_meetings").select("id,title,meeting_at,organizational_unit_id").ilike("title", pattern).order("meeting_at", { ascending: false }).limit(20),
      supabase.from("coordination_requests").select("id,title,status,updated_at").ilike("title", pattern).order("updated_at", { ascending: false }).limit(20),
      supabase.from("risks_and_issues").select("id,title,status,updated_at").ilike("title", pattern).order("updated_at", { ascending: false }).limit(20),
      supabase.from("operational_incidents").select("id,title,status,severity,updated_at").ilike("title", pattern).order("updated_at", { ascending: false }).limit(20),
      supabase.from("programme_sessions").select("id,title,starts_at").ilike("title", pattern).order("starts_at", { ascending: false }).limit(20),
    ]);
    missingModules = [meetings, requests, risks, incidents, sessions].some((result) => result.error?.code === "42P01");
    items = [
      ...(projects.data ?? []).map((row) => ({ id: row.id, title: row.name, detail: `Project · ${row.status.replaceAll("_", " ")}`, href: `/projects/${row.id}`, group: "Projects", updatedAt: row.updated_at })),
      ...(tasks.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Task · ${row.status.replaceAll("_", " ")}`, href: `/tasks`, group: "Tasks", updatedAt: row.updated_at })),
      ...(meetings.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Committee meeting · ${new Date(row.meeting_at).toLocaleDateString()}`, href: `/meetings/${row.id}`, group: "Meetings", updatedAt: row.meeting_at })),
      ...(requests.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Request · ${row.status.replaceAll("_", " ")}`, href: `/requests/${row.id}`, group: "Requests", updatedAt: row.updated_at })),
      ...(risks.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Risk or issue · ${row.status.replaceAll("_", " ")}`, href: "/risks", group: "Risks", updatedAt: row.updated_at })),
      ...(incidents.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Incident · ${row.severity} · ${row.status.replaceAll("_", " ")}`, href: "/incidents", group: "Incidents", updatedAt: row.updated_at })),
      ...(sessions.data ?? []).map((row) => ({ id: row.id, title: row.title, detail: `Programme session · ${new Date(row.starts_at).toLocaleString()}`, href: "/programme", group: "Programme", updatedAt: row.starts_at })),
    ].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)).slice(0, 100);
  }

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl"><Link href="/" className="inline-flex items-center gap-2 text-sm text-teal-800"><ArrowLeft size={15}/> Dashboard</Link><div className="mt-4"><p className="text-sm text-slate-500">Workspace / Search</p><h1 className="mt-1 text-2xl font-semibold">Search event records</h1><p className="mt-1 text-sm text-slate-500">Results follow your event and unit access in Supabase. Restricted contact details are not searched.</p></div>
    <form method="get" className="mt-5 flex gap-2 rounded-xl border border-slate-200 bg-white p-3"><label className="sr-only" htmlFor="q">Search terms</label><input id="q" name="q" defaultValue={q} autoFocus maxLength={100} placeholder="Search projects, tasks, meetings, requests, risks, incidents, or programme" className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm"/><button className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#0c3544] px-4 text-sm font-medium text-white"><SearchIcon size={16}/>Search</button></form>
    {query.length > 0 && query.length < 2 && <p className="mt-5 text-sm text-slate-500">Enter at least two characters to search.</p>}
    {query.length >= 2 && <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between"><h2 className="font-semibold">Results for “{query}”</h2><span className="text-xs text-slate-500">{items.length} results</span></div>{missingModules && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Some result sections are unavailable until their database migrations are applied.</p>}{items.length === 0 ? <p className="py-12 text-center text-sm text-slate-500">No matching records are visible to your account.</p> : <div className="mt-3 divide-y divide-slate-100">{items.map((item) => <Link key={`${item.group}-${item.id}`} href={item.href} className="block rounded-lg px-3 py-3 hover:bg-slate-50"><p className="text-xs text-teal-800">{item.group}</p><h3 className="mt-1 text-sm font-medium text-slate-900">{item.title}</h3><p className="mt-1 text-xs capitalize text-slate-500">{item.detail}</p></Link>)}</div>}</section>}
  </div></main>;
}
