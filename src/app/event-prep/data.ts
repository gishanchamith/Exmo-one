import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";

export async function getEventPrepContext() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberships, error: membershipError } = await supabase.from("memberships")
    .select("id,event_edition_id,organizational_unit_id,is_active,role_assignments(roles(name,permissions))")
    .eq("user_id", user.id).eq("is_active", true);
  const eventIds = [...new Set((memberships ?? []).map((item) => item.event_edition_id))];
  const unitIds = [...new Set((memberships ?? []).map((item) => item.organizational_unit_id))];
  const permissionsByUnit = new Map<string, string[]>();
  for (const membership of memberships ?? []) {
    const permissions = asRows(membership.role_assignments).flatMap((assignment) => asRows(assignment.roles))
      .flatMap((role) => Array.isArray(role.permissions) ? role.permissions : []);
    permissionsByUnit.set(membership.organizational_unit_id, [...(permissionsByUnit.get(membership.organizational_unit_id) ?? []), ...permissions]);
  }
  const eventWideManager = (memberships ?? []).some((membership) => asRows(membership.role_assignments).some((assignment) => asRows(assignment.roles).some((role) => ["Chairperson", "Vice Chairperson", "Executive Officer"].includes(role.name ?? ""))));
  const unitResult = eventWideManager
    ? await supabase.from("organizational_units").select("id,event_edition_id,name,unit_type,is_active").in("event_edition_id", eventIds.length ? eventIds : ["00000000-0000-0000-0000-000000000000"]).order("name")
    : await supabase.from("organizational_units").select("id,event_edition_id,name,unit_type,is_active").in("id", unitIds.length ? unitIds : ["00000000-0000-0000-0000-000000000000"]).order("name");
  const allUnits = unitResult.data ?? [];
  if (eventWideManager) {
    const eventPermissions = (memberships ?? []).flatMap((membership) => asRows(membership.role_assignments).flatMap((assignment) => asRows(assignment.roles)).filter((role) => ["Chairperson", "Vice Chairperson", "Executive Officer"].includes(role.name ?? "")).flatMap((role) => Array.isArray(role.permissions) ? role.permissions : []));
    for (const unit of allUnits) permissionsByUnit.set(unit.id, [...(permissionsByUnit.get(unit.id) ?? []), ...eventPermissions]);
  }
  const reportableUnitIds = [...permissionsByUnit].filter(([, permissions]) => permissions.includes("incidents.report") || permissions.includes("operations.manage")).map(([id]) => id);
  return { supabase, user, memberships: memberships ?? [], membershipError, eventIds, units: allUnits, unitError: unitResult.error, permissionsByUnit, manageableUnitIds: [...permissionsByUnit].filter(([, permissions]) => permissions.includes("eventprep.manage")).map(([id]) => id), peopleManageableUnitIds: [...permissionsByUnit].filter(([, permissions]) => permissions.includes("people.manage")).map(([id]) => id), operationsUnitIds: [...permissionsByUnit].filter(([, permissions]) => permissions.includes("operations.manage")).map(([id]) => id), reportableUnitIds, eventWideManager };
}
