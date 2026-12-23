import { redirect } from "next/navigation";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { asRows } from "@/lib/supabase/relations";

export async function committeeWork() {
  await io();
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [memberships, editions] = await Promise.all([
    supabase.from("memberships").select("id,event_edition_id,organizational_unit_id,ends_at,role_assignments(roles(permissions))")
      .eq("user_id", user.id).eq("is_active", true),
    supabase.from("event_editions").select("id,name,year,phase").eq("is_archived", false).order("year", { ascending: false }).limit(1),
  ]);
  const edition = editions.data?.[0];
  const eventId = edition?.id ?? "00000000-0000-0000-0000-000000000000";
  const unitResult = await supabase.from("organizational_units").select("id,name,parent_id,unit_type,is_active,event_edition_id")
    .eq("event_edition_id", eventId).eq("is_active", true).order("name");
  const units = unitResult.data ?? [];
  const now = new Date();
  const activeMemberships = (memberships.data ?? []).filter(m => m.event_edition_id === eventId && (!m.ends_at || new Date(m.ends_at) > now));
  const direct = new Map(activeMemberships.map(m => [m.organizational_unit_id, asRows(m.role_assignments)
    .flatMap(a => asRows(a.roles)).flatMap(r => Array.isArray(r.permissions) ? r.permissions as string[] : [])]));
  const byId = new Map(units.map(u => [u.id, u]));
  function can(unitId: string, permission: string) {
    const visited = new Set<string>();
    let id: string | null = unitId;
    while (id && !visited.has(id)) {
      visited.add(id);
      if (direct.get(id)?.includes(permission)) return true;
      id = byId.get(id)?.parent_id ?? null;
    }
    return false;
  }
  const managed = (...permissions: string[]) => units.filter(u => permissions.some(p => can(u.id, p)));
  return { supabase, user, edition, eventId, units, can, managed, activeMemberships,
    error: memberships.error || editions.error || unitResult.error };
}
