import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Network } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { createUnit, saveUnitDriveFolderLink } from "./actions";

export const instant = false;

type RoleRecord = { id: string; event_edition_id: string; name: string; description: string; permissions: unknown };

export default async function OrganizationPage() {
  await io();
  const now = new Date().getTime();
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: events, error: eventsError } = await supabase.from("event_editions")
    .select("id,name,year").eq("is_archived", false).order("year", { ascending: false });
  const eventIds = (events ?? []).map((event) => event.id);
  const emptyId = "00000000-0000-0000-0000-000000000000";
  const eventFilter = eventIds.length ? eventIds : [emptyId];
  const [unitResult, ownMembershipResult, roleResult] = await Promise.all([
    supabase.from("organizational_units").select("id,event_edition_id,parent_id,name,unit_type,is_active")
      .in("event_edition_id", eventFilter).order("name"),
    supabase.from("memberships").select("id,event_edition_id,organizational_unit_id,user_id,is_active,ends_at,role_assignments(roles(name,permissions))")
      .eq("user_id", user.id).eq("is_active", true).in("event_edition_id", eventFilter),
    supabase.from("roles").select("id,event_edition_id,name,description,permissions")
      .in("event_edition_id", eventFilter).order("name"),
  ]);
  const units = unitResult.data ?? [];
  const ownMemberships = (ownMembershipResult.data ?? []).filter((membership) => !membership.ends_at || new Date(membership.ends_at).getTime() > now);
  const roles = (roleResult.data ?? []) as RoleRecord[];
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const roleHasPermission = (membership: (typeof ownMemberships)[number], permission: string) => asRows(membership.role_assignments)
    .some((assignment) => asRows(assignment.roles).some((role) => Array.isArray(role.permissions) && role.permissions.includes(permission)));

  function hasUnitPermissionForMe(unitId: string, permission: string) {
    const visited = new Set<string>();
    let current = unitById.get(unitId);
    while (current && !visited.has(current.id)) {
      if (ownMemberships.some((membership) => membership.organizational_unit_id === current?.id && roleHasPermission(membership, permission))) return true;
      visited.add(current.id);
      current = current.parent_id ? unitById.get(current.parent_id) : undefined;
    }
    return false;
  }
  const executiveMemberships = ownMemberships.filter((membership) => unitById.get(membership.organizational_unit_id)?.unit_type === "executive");
  const organizationManagerEvents = new Set(executiveMemberships.filter((membership) => roleHasPermission(membership, "organization.manage"))
    .map((membership) => membership.event_edition_id));
  const driveManagerEvents = new Set(executiveMemberships.filter((membership) => roleHasPermission(membership, "meetings.manage"))
    .map((membership) => membership.event_edition_id));
  const canManageOrganization = organizationManagerEvents.size > 0;
  function canManageDriveFolder(unitId: string) {
    return driveManagerEvents.has(unitById.get(unitId)?.event_edition_id ?? "") || hasUnitPermissionForMe(unitId, "meetings.manage");
  }
  const roleUnitNames: Record<string, string[]> = {
    executive: ["Chairperson", "Vice Chairperson", "Executive Officer"],
    committee: ["Committee Head", "Assistant Committee Head", "Executive Committee Representative (ECR)", "Programme Head", "Programme Assistant Head", "Logistics Head", "Logistics Assistant Head", "Committee Member"],
    subcommittee: ["Subcommittee Lead", "Assistant Subcommittee Lead", "Subcommittee Member", "Committee Member"],
    faculty: ["Faculty Coordinator"],
    department: ["Department Coordinator"],
    departmental_oc: ["Departmental Coordinator", "Departmental OC Head", "Departmental OC Member"],
  };
  const roleScope = (name: string) => roleUnitNames.executive.includes(name) ? "Executive Committee"
    : roleUnitNames.committee.includes(name) ? "Main committee" : roleUnitNames.subcommittee.includes(name) ? "Subcommittee"
      : roleUnitNames.faculty.includes(name) ? "Faculty" : roleUnitNames.department.includes(name) ? "Department" : "Departmental OC";
  const accessLabels: [string, string][] = [["roles.manage", "Assign leadership roles"], ["organization.manage", "Manage organization structure"],
    ["members.manage", "Manage unit members"], ["tasks.manage", "Manage tasks and actions"], ["meetings.manage", "Manage meeting reports"],
    ["reports.review", "Review progress reports"], ["departments.read", "View committee progress"], ["event.read", "View event-wide information"]];
  const children = new Map<string, typeof units>();
  for (const unit of units) {
    const key = unit.parent_id ?? "root";
    children.set(key, [...(children.get(key) ?? []), unit]);
  }
  function renderBranch(parentId: string | null, depth = 0, path = new Set<string>()): React.ReactNode {
    return (children.get(parentId ?? "root") ?? []).map((unit) => path.has(unit.id) ? null : <div key={unit.id} style={{ paddingLeft: depth * 20 }} className="py-1">
      <div className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-slate-50"><Network size={15} className="text-teal-800"/><span className="text-sm font-medium">{unit.name}</span><span className="text-xs capitalize text-slate-400">{unit.unit_type.replaceAll("_", " ")}</span></div>
      {renderBranch(unit.id, depth + 1, new Set([...path, unit.id]))}
    </div>);
  }
  const driveLinkResult = units.length ? await supabase.from("organizational_units").select("id,drive_folder_url").in("id", units.map((unit) => unit.id)) : { data: [], error: null };
  const driveFolders = new Map((driveLinkResult.data ?? []).map((unit) => [unit.id, unit.drive_folder_url]));
  const linkedFolderCount = units.filter((unit) => driveFolders.get(unit.id)).length;

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">People &amp; structure / Governance</p><h1 className="mt-1 text-2xl font-semibold">Organization</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Review the event hierarchy and committee Drive folders. Manage people, membership terms, and roles in the Members section.</p></div><Link href="/members" className="rounded-lg bg-[#0c3544] px-3 py-2 text-sm font-medium text-white">Manage memberships</Link></div>
    {(eventsError || unitResult.error || ownMembershipResult.error || roleResult.error) && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Organization data could not fully load. Check the organization migrations and your membership permissions.</p>}
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Organization tree</h2>{units.length ? <div className="mt-4">{renderBranch(null)}</div> : <p className="mt-4 text-sm text-slate-500">No event structure is visible to your account.</p>}</section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><details><summary className="cursor-pointer list-none"><span className="font-semibold">Role access map</span><span className="ml-2 text-xs text-slate-500">{roles.length} standard roles · permissions follow the assigned unit</span></summary><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{roles.map((role) => <article key={role.id} className="rounded-lg border border-slate-200 p-3"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-semibold">{role.name}</h3><span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{roleScope(role.name)}</span></div><p className="mt-1 text-xs leading-5 text-slate-500">{role.description}</p><div className="mt-2 flex flex-wrap gap-1">{accessLabels.filter(([permission]) => Array.isArray(role.permissions) && role.permissions.includes(permission)).map(([, label]) => <span key={label} className="rounded-full bg-teal-50 px-2 py-1 text-[10px] text-teal-900">{label}</span>)}</div></article>)}</div><p className="mt-3 text-[11px] text-slate-500">Committee heads manage their committee and descendant subcommittees; subcommittee access does not extend to sibling teams. Cross-committee comparison shows summary metrics only.</p></details></section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-semibold">Committee Google Drive folders</h2><p className="mt-1 text-xs text-slate-500">Attach the existing folder for each unit. Access is still controlled by Google Drive sharing.</p></div><span className="text-xs text-slate-400">{linkedFolderCount} linked</span></div>{driveLinkResult.error && <p role="status" className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Apply the Google Workspace links migration to manage committee folders.</p>}{units.length > 0 && <div className="mt-3 divide-y divide-slate-100">{units.map((unit) => {
      const folderUrl = driveFolders.get(unit.id) ?? null;
      return <div key={unit.id} className="flex flex-wrap items-center gap-3 py-3"><div className="min-w-36 flex-1"><p className="text-sm font-medium">{unit.name}</p><p className="text-[10px] capitalize text-slate-400">{unit.unit_type.replaceAll("_", " ")}</p></div>{folderUrl && <a href={folderUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-teal-800">Open folder</a>}{!driveLinkResult.error && canManageDriveFolder(unit.id) && <form action={saveUnitDriveFolderLink} className="flex min-w-full gap-2 sm:min-w-[420px] sm:flex-1"><input type="hidden" name="unitId" value={unit.id}/><input name="url" type="url" defaultValue={folderUrl ?? ""} placeholder="https://drive.google.com/drive/folders/..." className="h-9 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-xs"/><button className="h-9 rounded-lg border border-teal-800 px-3 text-xs font-medium text-teal-900">Save</button></form>}{!folderUrl && !canManageDriveFolder(unit.id) && <span className="text-xs text-slate-400">Not linked</span>}</div>;
    })}</div>}</section>
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-semibold">Create organizational unit</h2>{events?.length && canManageOrganization ? <form action={createUnit} className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium">Event<select name="eventId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{events.map((event) => <option key={event.id} value={event.id}>{event.name} &apos;{String(event.year).slice(-2)}</option>)}</select></label><label className="text-xs font-medium">Parent unit<select name="parentId" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"><option value="">Top level</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label><label className="text-xs font-medium">Unit name<input name="name" required minLength={2} maxLength={120} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"/></label><label className="text-xs font-medium">Unit type<select name="unitType" className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm">{["committee", "subcommittee", "faculty", "department", "departmental_oc", "society", "working_group", "executive", "other"].map((type) => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</select></label><button className="h-10 rounded-lg bg-[#0c3544] text-sm font-medium text-white sm:col-span-2">Create unit</button></form> : <p className="mt-3 text-sm text-slate-500">{events?.length ? "Organization management permission is required." : "Seed the event edition before creating its organization."}</p>}</section>
  </div></main>;
}
