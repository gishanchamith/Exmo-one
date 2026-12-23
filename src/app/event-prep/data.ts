import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";

export async function getEventPrepContext() {
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const now = new Date().toISOString();
  const { data, error: membershipError } = await supabase.from("memberships")
    .select("id,event_edition_id,organizational_unit_id,is_active,role_assignments(roles(name,permissions))")
    .eq("user_id", user.id).eq("is_active", true).lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`);
  const memberships = data ?? [];
  const eventIds = [...new Set(memberships.map(item => item.event_edition_id))];
  const unitResult = eventIds.length ? await supabase.from("organizational_units")
    .select("id,event_edition_id,name,unit_type,parent_id,is_active").in("event_edition_id",eventIds).order("name")
    : { data: [], error: null };
  const units = unitResult.data ?? [];
  const byId = new Map(units.map(unit => [unit.id, unit]));
  const direct = new Map<string, Set<string>>();
  const executive = new Map<string, Set<string>>();
  for (const membership of memberships) {
    const unit = byId.get(membership.organizational_unit_id);
    if (!unit?.is_active) continue;
    const permissions = asRows(membership.role_assignments).flatMap(a => asRows(a.roles))
      .flatMap(role => Array.isArray(role.permissions) ? role.permissions as string[] : []);
    direct.set(unit.id, new Set([...(direct.get(unit.id) ?? []), ...permissions]));
    if (unit.unit_type === "executive") {
      executive.set(unit.event_edition_id, new Set([...(executive.get(unit.event_edition_id) ?? []), ...permissions]));
    }
  }
  const permissionsByUnit = new Map<string,string[]>();
  for (const unit of units.filter(unit => unit.is_active)) {
    const permissions = new Set(executive.get(unit.event_edition_id) ?? []);
    const visited = new Set<string>();
    let current = byId.get(unit.id);
    while (current?.is_active && !visited.has(current.id)) {
      visited.add(current.id);
      for (const permission of direct.get(current.id) ?? []) permissions.add(permission);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    permissionsByUnit.set(unit.id,[...permissions]);
  }
  const withPermission = (permission:string) => [...permissionsByUnit].filter(([,permissions]) => permissions.includes(permission)).map(([id])=>id);
  const eventWide = (permission:string) => new Set([...executive].filter(([,permissions])=>permissions.has(permission)).map(([id])=>id));
  return {
    supabase,user,memberships,membershipError,eventIds,units,unitError:unitResult.error,permissionsByUnit,
    manageableUnitIds:withPermission("eventprep.manage"),peopleManageableUnitIds:withPermission("people.manage"),
    operationsUnitIds:withPermission("operations.manage"),
    reportableUnitIds:[...new Set([...withPermission("incidents.report"),...withPermission("operations.manage")])],
    eventWidePeopleIds:eventWide("people.manage"),eventWideAnnouncementIds:eventWide("announcements.publish"),
    announcementUnitIds:withPermission("announcements.publish"),
  };
}
