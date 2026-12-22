"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function createProject(formData: FormData) {
  const parsed = z.object({
    name: z.string().trim().min(3).max(160),
    description: z.string().trim().max(4000).default(""),
    unitId: z.string().uuid(),
    startsOn: z.string().optional(),
    dueOn: z.string().optional(),
    priority: z.enum(["low","normal","high","critical"]),
  }).safeParse({
    name: formData.get("name"), description: formData.get("description") ?? "",
    unitId: formData.get("unitId"), startsOn: formData.get("startsOn") || undefined,
    dueOn: formData.get("dueOn") || undefined, priority: formData.get("priority") || "normal",
  });
  if (!parsed.success) throw new Error("Check project details and try again.");
  const supabase = await createClient();
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Sign in is required.");
  const { data: unit } = await supabase.from("organizational_units").select("event_edition_id").eq("id", parsed.data.unitId).maybeSingle();
  if (!unit) throw new Error("You do not have access to that organizational unit.");
  if (parsed.data.startsOn && parsed.data.dueOn && parsed.data.dueOn < parsed.data.startsOn) throw new Error("The deadline must be on or after the start date.");
  const { error } = await supabase.from("projects").insert({
    event_edition_id: unit.event_edition_id,
    owner_unit_id: parsed.data.unitId,
    name: parsed.data.name,
    description: parsed.data.description,
    status: "proposed",
    priority: parsed.data.priority,
    starts_on: parsed.data.startsOn || null,
    due_on: parsed.data.dueOn || null,
    created_by: user.id,
  });
  if (error) throw new Error("Project could not be saved. Check unit access and migration status.");
  revalidatePath("/projects");
  revalidatePath("/tasks");
}
