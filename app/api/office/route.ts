import { ensureSchema, sql } from "@/lib/db";
import { llmProvider } from "@/lib/llm";
import { slotHour } from "@/lib/pipeline";
import { COORDINATOR, SITES } from "@/lib/sites";

export const dynamic = "force-dynamic";

/** Everything the office dashboard shows, in one call. */
export async function GET() {
  await ensureSchema();
  const db = sql();
  const [agents, rooms, active, published, counts, activity, briefs] = await Promise.all([
    db.query(`SELECT site, role, status, activity, article_id, updated_at FROM agents`),
    db.query(`SELECT site, paused, run_now FROM rooms`),
    db.query(`SELECT id, site, status, coalesce(title, source_title) AS title, source_name, source_url, revisions, attempts, error, stage_started_at, created_at, review FROM articles WHERE status IN ('researching','writing','editing','publishing') ORDER BY id`),
    db.query(`SELECT * FROM (SELECT id, site, title, slug, category, word_count, published_at, review->>'score' AS score, row_number() OVER (PARTITION BY site ORDER BY published_at DESC) AS rn FROM articles WHERE status='published') x WHERE rn <= 8 ORDER BY published_at DESC`),
    db.query(`SELECT site,
        count(*) FILTER (WHERE status='published') AS total,
        count(*) FILTER (WHERE status='published' AND published_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS today,
        count(*) FILTER (WHERE status IN ('rejected','failed') AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS rejected_today
      FROM articles GROUP BY site`),
    db.query(`SELECT id, site, role, message, level, article_id, created_at FROM activity ORDER BY id DESC LIMIT 120`),
    db.query(`SELECT site, brief FROM briefs WHERE day = (now() AT TIME ZONE 'UTC')::date`),
  ]);
  const hour = new Date().getUTCHours();
  return Response.json(
    {
      now: new Date().toISOString(),
      llm: llmProvider(),
      coordinator: { ...COORDINATOR, ...(agents.find((a: any) => a.site === "hq" && a.role === "coordinator") ?? { status: "idle", activity: "Getting ready" }) },
      rooms: SITES.map((s) => {
        const c: any = counts.find((x: any) => x.site === s.id) ?? {};
        const today = Number(c.today ?? 0);
        const r: any = rooms.find((x: any) => x.site === s.id) ?? {};
        return {
          id: s.id,
          room: s.room,
          name: s.name,
          domain: s.domains[0],
          url: `https://${s.domains[0]}`,
          accent: s.theme.accent,
          office: s.office,
          target: s.postsPerDay,
          today,
          total: Number(c.total ?? 0),
          rejectedToday: Number(c.rejected_today ?? 0),
          nextSlotUtc: today < s.postsPerDay ? slotHour(s, today) : null,
          paused: Boolean(r.paused),
          brief: (briefs.find((b: any) => b.site === s.id) as any)?.brief ?? null,
          workers: s.workers.map((w) => {
            const a: any = agents.find((x: any) => x.site === s.id && x.role === w.role) ?? {};
            return { ...w, status: a.status ?? "idle", activity: a.activity ?? "Waiting for the first assignment", articleId: a.article_id ?? null, updatedAt: a.updated_at ?? null };
          }),
          active: active.filter((a: any) => a.site === s.id),
          published: published.filter((a: any) => a.site === s.id),
        };
      }),
      activity,
      utcHour: hour,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
