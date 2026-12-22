import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Download, FileSpreadsheet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";

export const instant = false;

const exports = [
  ["projects", "Projects", "Project status, priority, and dates."],
  ["tasks", "Tasks", "Task status, progress, unit, and due date. Assignee identities are omitted."],
  ["meetings", "Committee meeting reports", "Meeting schedule and summary; individual attendance and Drive links are omitted."],
  ["incidents", "Incident register", "Incident type, severity, workflow status, and key timestamps. Descriptions and contacts are omitted."],
  ["reports", "Weekly reports", "Unit reporting periods, summary, blockers, and next priorities."],
] as const;

export default async function ExportsPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships, error } = await supabase.from("memberships").select("role_assignments(roles(permissions))").eq("user_id", user.id).eq("is_active", true);
  const canExport = (memberships ?? []).some((membership) => asRows(membership.role_assignments).some((assignment) => asRows(assignment.roles).some((role) => Array.isArray(role.permissions) && role.permissions.includes("exports.read"))));
  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl"><Link href="/" className="inline-flex items-center gap-2 text-sm text-teal-800"><ArrowLeft size={15}/> Dashboard</Link><div className="mt-4"><p className="text-sm text-slate-500">Post-event / Data exports</p><h1 className="mt-1 text-2xl font-semibold">Download event data</h1><p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Exports are generated on request from records your account can read. Each file is capped at 2,000 rows and avoids unnecessary personal contact data.</p></div>
    {error && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Could not load your event export permission. Apply the Phase 5 migration and check your role.</p>}
    {!error && !canExport && <p role="status" className="mt-5 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">An event export permission is required. Ask an event administrator to assign an export role.</p>}
    {canExport && <div className="mt-6 grid gap-4 sm:grid-cols-2">{exports.map(([kind, title, description]) => <article key={kind} className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-start justify-between"><div className="grid size-10 place-items-center rounded-lg bg-teal-50 text-teal-900"><FileSpreadsheet size={18}/></div><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-medium text-slate-600">CSV · 2,000 max</span></div><h2 className="mt-4 font-semibold">{title}</h2><p className="mt-1 min-h-10 text-sm leading-5 text-slate-500">{description}</p><a href={`/api/exports?kind=${kind}`} className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#0c3544] px-3 text-sm font-medium text-white"><Download size={15}/> Download CSV</a></article>)}</div>}
  </div></main>;
}
