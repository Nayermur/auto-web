import { after } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { runAll } from "@/lib/pipeline";
import { getSite } from "@/lib/sites";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Office controls (only reachable on the private project URL). */
export async function POST(req: Request) {
  const { action, site } = (await req.json().catch(() => ({}))) as { action?: string; site?: string };
  if (!site || !getSite(site)) return Response.json({ error: "unknown room" }, { status: 400 });
  await ensureSchema();
  await sql().query(`INSERT INTO rooms (site) VALUES ($1) ON CONFLICT DO NOTHING`, [site]);
  if (action === "pause" || action === "resume") {
    await sql().query(`UPDATE rooms SET paused=$2, updated_at=now() WHERE site=$1`, [site, action === "pause"]);
    await sql().query(`INSERT INTO activity (site, role, message) VALUES ($1,'coordinator',$2)`, [site, action === "pause" ? "Room paused by the owner" : "Room resumed by the owner"]);
    return Response.json({ ok: true });
  }
  if (action === "run") {
    await sql().query(`UPDATE rooms SET run_now=true WHERE site=$1`, [site]);
    await sql().query(`INSERT INTO activity (site, role, message) VALUES ($1,'coordinator','The owner asked this room to start a new article now')`, [site]);
    after(() => runAll({ site, force: false, budgetMs: 280_000 }).then(() => undefined));
    return Response.json({ ok: true });
  }
  return Response.json({ error: "unknown action" }, { status: 400 });
}
