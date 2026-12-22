import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { Search, ShieldCheck, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";
import { AddMemberForm } from "./add-member-form";
import { CreateMemberAccountForm } from "./create-member-account-form";
import { MembershipEditForm } from "./membership-edit-form";
import { RoleAssignmentForm } from "./role-assignment-form";
import { RoleRemovalList } from "./role-removal-list";

export const instant = false;

type DirectoryRow = {
  event_edition_id: string;
  organizational_unit_id: string;
  user_id: string;
  full_name: string;
  is_active: boolean;
};
type RoleRecord = { id: string; event_edition_id: string; name: string; description: string; is_system_role: boolean; permissions: unknown };

function hasPermission(membership: { role_assignments?: unknown }, permission: string) {
  return asRows(membership.role_assignments as { roles?: unknown }[] | { roles?: unknown } | null)
    .some((assignment) => asRows(assignment.roles as { permissions?: unknown }[] | { permissions?: unknown } | null)
      .some((role) => Array.isArray(role.permissions) && role.permissions.includes(permission)));
}

export default async function MembersPage({ searchParams }: PageProps<"/members">) {
  await io();
  const params = await searchParams;
  const query = (typeof params.q === "string" ? params.q : "").trim().slice(0, 100);
  const currentTimestamp = new Date().getTime();
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: ownMembershipRows, error: ownMembershipError } = await supabase.from("memberships")
    .select("id,event_edition_id,organizational_unit_id,user_id,is_active,ends_at,role_assignments(roles(name,permissions))")
    .eq("user_id", user.id).eq("is_active", true);
  const ownMemberships = (ownMembershipRows ?? []).filter((membership) => !membership.ends_at || new Date(membership.ends_at).getTime() > currentTimestamp);
  const eventIds = [...new Set(ownMemberships.map((membership) => membership.event_edition_id))];
  const noEvent = "00000000-0000-0000-0000-000000000000";
  const eventFilter = eventIds.length ? eventIds : [noEvent];
  const [eventResult, unitResult, membershipResult, roleResult, directoryResult] = await Promise.all([
    supabase.from("event_editions").select("id,name,year,is_archived").in("id", eventFilter),
    supabase.from("organizational_units").select("id,event_edition_id,parent_id,name,unit_type,is_active").in("event_edition_id", eventFilter).order("name"),
    supabase.from("memberships").select("id,event_edition_id,organizational_unit_id,user_id,title,is_active,starts_at,ends_at,role_assignments(role_id,roles(id,name,permissions))")
      .in("event_edition_id", eventFilter).order("created_at", { ascending: false }).limit(2000),
    supabase.from("roles").select("id,event_edition_id,name,description,is_system_role,permissions")
      .in("event_edition_id", eventFilter).order("name"),
    supabase.rpc("get_member_directory", { search_text: query || null }),
  ]);
  const events = eventResult.data ?? [];
  const units = unitResult.data ?? [];
  const memberships = membershipResult.data ?? [];
  const roles = (roleResult.data ?? []) as RoleRecord[];
  const directory = (directoryResult.data ?? []) as DirectoryRow[];
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const eventById = new Map(events.map((event) => [event.id, event]));
  const namesByMember = new Map(directory.map((member) => [`${member.organizational_unit_id}:${member.user_id}`, member.full_name]));
  const matchingMembers = new Set(directory.map((member) => `${member.organizational_unit_id}:${member.user_id}`));
  const isCurrentlyActive = (membership: (typeof memberships)[number]) => membership.is_active
    && (!membership.ends_at || new Date(membership.ends_at).getTime() > currentTimestamp);
  const visibleMemberships = directoryResult.error || !query ? memberships : memberships.filter((membership) =>
    matchingMembers.has(`${membership.organizational_unit_id}:${membership.user_id}`));

  const membershipHasPermission = (membership: (typeof ownMemberships)[number], permission: string) =>
    hasPermission(membership, permission);
  function hasUnitPermissionForMe(unitId: string, permission: string) {
    let current = unitById.get(unitId);
    while (current) {
      if (ownMemberships.some((membership) => membership.organizational_unit_id === current?.id
        && membershipHasPermission(membership, permission))) return true;
      current = current.parent_id ? unitById.get(current.parent_id) : undefined;
    }
    return false;
  }
  const executiveMemberships = ownMemberships.filter((membership) => unitById.get(membership.organizational_unit_id)?.unit_type === "executive"
    && eventById.get(membership.event_edition_id)?.is_archived === false);
  const eventMemberManagers = new Set(executiveMemberships.filter((membership) => membershipHasPermission(membership, "members.manage"))
    .map((membership) => membership.event_edition_id));
  const roleManagerEvents = new Set(executiveMemberships.filter((membership) => membershipHasPermission(membership, "roles.manage"))
    .map((membership) => membership.event_edition_id));
  const manageableUnits = units.filter((unit) => unit.is_active && eventById.get(unit.event_edition_id)?.is_archived === false
    && (eventMemberManagers.has(unit.event_edition_id) || hasUnitPermissionForMe(unit.id, "members.manage")));
  const manageableUnitIds = new Set(manageableUnits.map((unit) => unit.id));
  const manageableMemberships = memberships.filter((membership) => manageableUnitIds.has(membership.organizational_unit_id));

  const roleNamesByUnitType: Record<string, string[]> = {
    executive: ["Chairperson", "Vice Chairperson", "Executive Officer"],
    committee: ["Committee Head", "Assistant Committee Head", "Executive Committee Representative (ECR)", "Programme Head", "Programme Assistant Head", "Logistics Head", "Logistics Assistant Head", "Committee Member"],
    subcommittee: ["Subcommittee Lead", "Assistant Subcommittee Lead", "Subcommittee Member", "Committee Member"],
    faculty: ["Faculty Coordinator"],
    department: ["Department Coordinator"],
    departmental_oc: ["Departmental Coordinator", "Departmental OC Head", "Departmental OC Member"],
  };
  const unitManagerAssignable: Record<string, string[]> = {
    committee: ["Assistant Committee Head", "Executive Committee Representative (ECR)", "Programme Head", "Programme Assistant Head", "Logistics Head", "Logistics Assistant Head", "Committee Member"],
    subcommittee: ["Subcommittee Lead", "Assistant Subcommittee Lead", "Subcommittee Member"],
    departmental_oc: ["Departmental OC Member"],
  };
  function canAssignRole(unit: (typeof units)[number], role: RoleRecord) {
    if (!(roleNamesByUnitType[unit.unit_type] ?? []).includes(role.name)) return false;
    if (roleManagerEvents.has(unit.event_edition_id)) return true;
    if (!role.is_system_role || !hasUnitPermissionForMe(unit.id, "members.manage")) return false;
    if (unit.unit_type === "subcommittee" && role.name === "Subcommittee Lead") return hasUnitPermissionForMe(unit.id, "members.manage")
      && ownMemberships.some((membership) => membership.organizational_unit_id === unit.parent_id && membershipHasPermission(membership, "members.manage"));
    return (unitManagerAssignable[unit.unit_type] ?? []).includes(role.name);
  }
  function canRemoveRole(membership: (typeof memberships)[number], unit: (typeof units)[number], role: RoleRecord) {
    if (!(roleNamesByUnitType[unit.unit_type] ?? []).includes(role.name)) return false;
    if (roleManagerEvents.has(membership.event_edition_id)) return true;
    return isCurrentlyActive(membership) && canAssignRole(unit, role);
  }

  const roleAssignmentOptions = manageableMemberships.filter(isCurrentlyActive).flatMap((membership) => {
    const unit = unitById.get(membership.organizational_unit_id);
    if (!unit) return [];
    const availableRoles = roles.filter((role) => role.event_edition_id === membership.event_edition_id && canAssignRole(unit, role));
    if (!availableRoles.length) return [];
    const event = eventById.get(membership.event_edition_id);
    const eventLabel = event ? `${event.name} '${String(event.year).slice(-2)}` : "Event";
    return [{ membershipId: membership.id, memberLabel: namesByMember.get(`${unit.id}:${membership.user_id}`) ?? `Account ${membership.user_id.slice(0, 8)}`,
      unitLabel: `${eventLabel} / ${unit.name}`, unitType: unit.unit_type, roles: availableRoles.map((role) => ({ id: role.id, name: role.name, description: role.description })) }];
  });
  const roleRemovalOptions = manageableMemberships.flatMap((membership) => {
    const unit = unitById.get(membership.organizational_unit_id);
    if (!unit) return [];
    const assignedRoles = asRows(membership.role_assignments).flatMap((assignment) => {
      const role = roles.find((candidate) => candidate.id === assignment.role_id);
      return role && canRemoveRole(membership, unit, role) ? [{ id: role.id, name: role.name }] : [];
    });
    if (!assignedRoles.length) return [];
    return [{ membershipId: membership.id, memberLabel: namesByMember.get(`${unit.id}:${membership.user_id}`) ?? `Account ${membership.user_id.slice(0, 8)}`,
      unitLabel: unit.name, roles: assignedRoles }];
  });
  const createAccountUnits = manageableUnits.map((unit) => {
    const event = eventById.get(unit.event_edition_id);
    const eventLabel = event ? `${event.name} '${String(event.year).slice(-2)}` : "Event";
    return {
      id: unit.id,
      name: `${eventLabel} / ${unit.name} (${unit.unit_type.replaceAll("_", " ")})`,
      roles: roles.filter((role) => role.event_edition_id === unit.event_edition_id && canAssignRole(unit, role))
        .map((role) => ({ id: role.id, name: role.name })),
    };
  });
  const activeCount = visibleMemberships.filter(isCurrentlyActive).length;
  const unitCount = new Set(visibleMemberships.map((membership) => membership.organizational_unit_id)).size;
  const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

  return <main className="min-h-screen bg-[#f5f7f8] px-5 py-8 sm:px-8"><div className="mx-auto max-w-6xl">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm text-slate-500">People &amp; structure / HR</p><h1 className="mt-1 text-2xl font-semibold">Membership management</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Add accounts to units, assign permitted roles, update membership terms, and keep a clear history when someone leaves.</p></div><Link href="/organization" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">View organization structure</Link></div>
    {(ownMembershipError || unitResult.error || membershipResult.error || roleResult.error) && <p role="status" className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Membership data could not fully load. Check the membership and role migrations and your unit permissions.</p>}
    {directoryResult.error && <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Member names and search need the scoped member directory migration. Records are shown by account ID until that migration is applied.</p>}
    <section className="mt-6 grid gap-3 sm:grid-cols-3"><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Visible memberships</p><p className="mt-1 text-2xl font-semibold">{visibleMemberships.length}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Currently active</p><p className="mt-1 text-2xl font-semibold">{activeCount}</p></article><article className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Units represented</p><p className="mt-1 text-2xl font-semibold">{unitCount}</p></article></section>

    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Users size={17} className="text-teal-800"/><h2 className="font-semibold">Create a new member account</h2></div><p className="mt-1 text-xs leading-5 text-slate-500">Create accounts only in units within your hierarchy scope. Choose a role your position is authorized to assign.</p>{manageableUnits.length ? <div className="mt-3"><CreateMemberAccountForm units={createAccountUnits}/></div> : <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm leading-6 text-slate-500">You need the members.manage permission on an active unit to create accounts.</p>}</section>
      <section className="rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><ShieldCheck size={17} className="text-teal-800"/><h2 className="font-semibold">Roles and access</h2></div><p className="mt-1 text-xs leading-5 text-slate-500">Role choices are limited to the selected unit and your authority. Executive role managers can assign leadership roles; unit leads can assign roles allowed for their branch.</p>{roleAssignmentOptions.length ? <RoleAssignmentForm options={roleAssignmentOptions}/> : <p className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">There are no role assignments available in your current scope.</p>}<RoleRemovalList options={roleRemovalOptions}/></section>
    </div>

    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex items-center gap-2"><Users size={17} className="text-teal-800"/><h2 className="font-semibold">Add an existing account to another unit</h2></div><p className="mt-1 text-xs leading-5 text-slate-500">Use this for people who already have an EXMO One login. Their account stays the same; this adds a unit membership.</p>{manageableUnits.length ? <div className="mt-3 max-w-xl"><AddMemberForm units={manageableUnits.map((unit) => ({ id: unit.id, name: `${eventById.get(unit.event_edition_id)?.name ?? "Event"} '${String(eventById.get(unit.event_edition_id)?.year ?? "").slice(-2)} / ${unit.name} (${unit.unit_type.replaceAll("_", " ")})` }))}/></div> : null}</section>

    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Membership records</h2><p className="mt-1 text-xs text-slate-500">Search people, units, position titles, and roles. Inactive records remain available for audit history.</p></div><form method="get" className="flex w-full gap-2 sm:w-auto"><label className="sr-only" htmlFor="member-search">Search memberships</label><input id="member-search" name="q" defaultValue={query} placeholder="Search members, units, roles" maxLength={100} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm sm:w-72"/><button className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0c3544] px-3 text-sm font-medium text-white"><Search size={15}/> Search</button></form></div>
      {visibleMemberships.length === 0 ? <div className="grid justify-items-center py-14 text-center"><Users size={30} className="text-slate-300"/><p className="mt-3 text-sm font-medium">No matching memberships</p><p className="mt-1 text-xs text-slate-500">Try another search or check your membership permissions.</p></div> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[920px] text-left"><thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-400"><th className="pb-3 font-semibold">Member</th><th className="pb-3 font-semibold">Unit / event</th><th className="pb-3 font-semibold">Roles</th><th className="pb-3 font-semibold">Status</th><th className="pb-3 font-semibold">Term</th><th className="pb-3 font-semibold">Manage</th></tr></thead><tbody className="divide-y divide-slate-100">{visibleMemberships.map((membership) => {
        const unit = unitById.get(membership.organizational_unit_id);
        const isActive = isCurrentlyActive(membership);
        const roleNames = asRows(membership.role_assignments).map((assignment) => asRows(assignment.roles)[0]?.name).filter(Boolean);
        const canManageThisMembership = manageableUnitIds.has(membership.organizational_unit_id);
        return <tr key={membership.id}>
          <td className="py-3 pr-3"><p className="text-sm font-medium text-slate-900">{namesByMember.get(`${membership.organizational_unit_id}:${membership.user_id}`) ?? `Account ${membership.user_id.slice(0, 8)}`}</p>{membership.title && <p className="mt-0.5 text-xs text-slate-500">{membership.title}</p>}</td>
          <td className="py-3 pr-3"><p className="text-sm text-slate-700">{unit?.name ?? "Unit unavailable"}</p><p className="mt-0.5 text-[10px] text-slate-400">{eventById.get(membership.event_edition_id)?.name ?? "Event"} {eventById.get(membership.event_edition_id)?.year ?? ""}</p></td>
          <td className="py-3 pr-3"><div className="flex max-w-56 flex-wrap gap-1">{roleNames.length ? roleNames.map((role) => <span key={role} className="rounded-full bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{role}</span>) : <span className="text-xs text-slate-400">No role assigned</span>}</div></td>
          <td className="py-3 pr-3"><span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>{isActive ? "Active" : membership.is_active ? "Term ended" : "Inactive"}</span></td>
          <td className="py-3 pr-3 text-xs text-slate-500">{dateFormatter.format(new Date(membership.starts_at))}<br/>{membership.ends_at ? `to ${dateFormatter.format(new Date(membership.ends_at))}` : "No end date"}</td>
          <td className="py-3">{canManageThisMembership ? <MembershipEditForm membershipId={membership.id} title={membership.title} isActive={membership.is_active} endsAt={membership.ends_at}/> : <span className="text-xs text-slate-400">View only</span>}</td>
        </tr>;
      })}</tbody></table></div>}
      <p className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-400"><ShieldCheck size={13}/> Personal contact details are not shown. Ending a membership keeps its reporting and audit history.</p>
    </section>
  </div></main>;
}
