import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return Response.json({ status: "degraded", database: "not_configured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const { data, error } = await supabase.rpc("health_check");
  if (error || data !== true) {
    return Response.json({ status: "degraded", database: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return Response.json({ status: "ok", database: "reachable" }, { headers: { "Cache-Control": "no-store" } });
}
