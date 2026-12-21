import { revalidatePath } from "next/cache";
import { dailyBrief, edit, prepareForPublishing, research, scout, slugify, write, type Draft } from "./agents";
import { ensureSchema, sql, type ArticleRow } from "./db";
import { ROLES, SITES, getSite, worker, type AgentRole, type Site } from "./sites";
import { fetchArticleText, fetchSiteItems } from "./sources";

export const ACTIVE = ["researching", "writing", "editing", "publishing"] as const;
const MAX_REJECTS_PER_DAY = 6;
const MAX_ATTEMPTS = 3;

// ---------- office state helpers ----------
async function setAgent(site: string, role: string, status: "idle" | "working" | "error", activity: string, articleId: number | null = null) {
  await sql().query(
    `INSERT INTO agents (site, role, status, activity, article_id, updated_at) VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (site, role) DO UPDATE SET status=$3, activity=$4, article_id=$5, updated_at=now()`,
    [site, role, status, activity.slice(0, 300), articleId],
  );
}

async function log(site: string, role: string, message: string, level: "info" | "success" | "warn" | "error" = "info", articleId: number | null = null) {
  await sql().query(`INSERT INTO activity (site, role, message, level, article_id) VALUES ($1,$2,$3,$4,$5)`, [site, role, message.slice(0, 500), level, articleId]);
}

async function setStatus(id: number, status: string, extra: Record<string, unknown> = {}) {
  const keys = Object.keys(extra);
  const sets = keys.map((k, i) => `${k} = $${i + 3}`);
  await sql().query(
    `UPDATE articles SET status=$2, attempts=0${"error" in extra ? "" : ", error=NULL"}, stage_started_at=now(), updated_at=now()${sets.length ? ", " + sets.join(", ") : ""} WHERE id=$1`,
    [id, status, ...keys.map((k) => {
      const v = extra[k];
      return v !== null && typeof v === "object" && !Array.isArray(v) ? JSON.stringify(v) : Array.isArray(v) && k !== "tags" ? JSON.stringify(v) : v;
    })],
  );
}

// ---------- leases ----------
async function acquireLease(site: string, seconds: number): Promise<boolean> {
  await sql().query(`INSERT INTO rooms (site) VALUES ($1) ON CONFLICT (site) DO NOTHING`, [site]);
  const rows = await sql().query(
    `UPDATE rooms SET lease_until = now() + ($2 || ' seconds')::interval
     WHERE site=$1 AND (lease_until IS NULL OR lease_until < now()) RETURNING site`,
    [site, String(seconds)],
  );
  return rows.length > 0;
}

async function releaseLease(site: string) {
  await sql().query(`UPDATE rooms SET lease_until = NULL WHERE site=$1`, [site]);
}

// ---------- schedule ----------
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** UTC hour at which slot n (0-based) of the day opens. */
export function slotHour(site: Site, n: number): number {
  const spacing = Math.floor(16 / Math.max(1, site.postsPerDay));
  return site.firstSlotUtc + n * spacing;
}

async function todayCounts(site: string) {
  const rows = await sql().query(
    `SELECT
       count(*) FILTER (WHERE status='published' AND published_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS published,
       count(*) FILTER (WHERE status IN ('rejected','failed') AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS rejected
     FROM articles WHERE site=$1`,
    [site],
  );
  return { published: Number(rows[0].published), rejected: Number(rows[0].rejected) };
}

async function recentTitles(site: string, n = 40): Promise<string[]> {
  const rows = await sql().query(
    `SELECT coalesce(title, source_title) AS t FROM articles WHERE site=$1 AND status IN ('published','researching','writing','editing','publishing') ORDER BY id DESC LIMIT $2`,
    [site, n],
  );
  return rows.map((r: any) => r.t).filter(Boolean);
}

async function getBrief(site: Site): Promise<string> {
  const rows = await sql().query(`SELECT brief FROM briefs WHERE site=$1 AND day=$2`, [site.id, todayUtc()]);
  if (rows.length) return rows[0].brief;
  await setAgent("hq", "coordinator", "working", `Writing today's brief for the ${site.room}`);
  const brief = await dailyBrief(site, await recentTitles(site.id, 20));
  await sql().query(`INSERT INTO briefs (site, day, brief) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [site.id, todayUtc(), brief]);
  await log(site.id, "coordinator", `Today's brief: ${brief}`, "info");
  await setAgent("hq", "coordinator", "idle", `Sent today's brief to the ${site.room}`);
  return brief;
}

// ---------- steps ----------
async function stepScout(site: Site): Promise<boolean> {
  const w = worker(site, "scout");
  const brief = await getBrief(site);
  await setAgent(site.id, "scout", "working", `Reading ${site.sources.length} news feeds`);
  const used = await sql().query(`SELECT source_url FROM articles WHERE site=$1 AND source_url IS NOT NULL ORDER BY id DESC LIMIT 1000`, [site.id]);
  const usedSet = new Set<string>(used.map((r: any) => r.source_url));
  const { items, errors } = await fetchSiteItems(site, usedSet);
  if (errors.length) await log(site.id, "scout", `Some feeds failed: ${errors.join("; ")}`, "warn");
  const fresh = items.filter((i) => !usedSet.has(i.link));
  if (!fresh.length) {
    await setAgent(site.id, "scout", "idle", "No new stories in the feeds; will check again soon");
    await log(site.id, "scout", `${w.name} found no new stories in the feeds`, "warn");
    return false;
  }
  await setAgent(site.id, "scout", "working", `Choosing the best of ${fresh.length} fresh stories`);
  const pick = await scout(site, fresh, await recentTitles(site.id), brief);
  if (!pick) {
    await setAgent(site.id, "scout", "idle", "Nothing worth an article right now");
    await log(site.id, "scout", `${w.name} found nothing worth an article right now`, "warn");
    return false;
  }
  const item = fresh[pick.index];
  const rows = await sql().query(
    `INSERT INTO articles (site, status, source_url, source_title, source_name, source_summary, source_content, angle, kind, sources)
     VALUES ($1,'researching',$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [site.id, item.link, item.title, item.feed, item.summary, item.content ?? null, pick.angle, pick.kind, JSON.stringify([{ name: item.feed, url: item.link }])],
  );
  const id = rows[0].id as number;
  await log(site.id, "scout", `${w.name} picked "${item.title}" (${item.feed}). Angle: ${pick.angle}`, "info", id);
  await setAgent(site.id, "scout", "idle", `Handed "${item.title}" to ${worker(site, "researcher").name}`, id);
  return true;
}

async function stepResearch(site: Site, a: ArticleRow) {
  const w = worker(site, "researcher");
  await setAgent(site.id, "researcher", "working", `Reading the source: "${a.source_title}"`, a.id);
  const page = await fetchArticleText(a.source_url!);
  // Some sites block page downloads; many feeds carry the full article instead. Use the richer one.
  const feedText = a.source_content ?? "";
  const text = feedText.length > page.length ? feedText : page;
  await setAgent(site.id, "researcher", "working", `Checking facts in "${a.source_title}"`, a.id);
  const r = await research(site, { title: a.source_title!, feed: a.source_name!, link: a.source_url!, summary: a.source_summary ?? "" }, text);
  if (r.verdict !== "pass" || r.facts.length < 4) {
    await setStatus(a.id, "rejected", { error: `Research: ${r.concerns || "not enough verifiable facts"}` });
    await log(site.id, "researcher", `${w.name} dropped "${a.source_title}": ${r.concerns || "not enough verifiable facts"}`, "warn", a.id);
    await setAgent(site.id, "researcher", "idle", `Dropped a weak story`, a.id);
    return;
  }
  await setStatus(a.id, "writing", { facts: r.facts, research_notes: r.context });
  await log(site.id, "researcher", `${w.name} verified ${r.facts.length} facts for "${a.source_title}"`, "info", a.id);
  await setAgent(site.id, "researcher", "idle", `Sent ${r.facts.length} facts to ${worker(site, "writer").name}`, a.id);
}

async function stepWrite(site: Site, a: ArticleRow) {
  const w = worker(site, "writer");
  const isRevision = a.revisions > 0 && a.draft && a.review;
  await setAgent(site.id, "writer", "working", isRevision ? `Revising "${a.draft!.title}" (round ${a.revisions})` : `Writing about "${a.source_title}"`, a.id);
  const brief = await getBrief(site);
  const draft = await write(
    site,
    { headline: a.source_title!, sourceName: a.source_name!, angle: a.angle ?? "", kind: a.kind ?? "news", facts: a.facts ?? [], context: a.research_notes ?? "", brief },
    isRevision ? { previous: a.draft as Draft, feedback: a.review!.feedback } : undefined,
  );
  const words = draft.body_md.split(/\s+/).length;
  await setStatus(a.id, "editing", { draft, title: draft.title });
  await log(site.id, "writer", `${w.name} ${isRevision ? "revised" : "wrote"} "${draft.title}" (${words} words)`, "info", a.id);
  await setAgent(site.id, "writer", "idle", `Sent "${draft.title}" to ${worker(site, "editor").name}`, a.id);
}

async function stepEdit(site: Site, a: ArticleRow) {
  const w = worker(site, "editor");
  const draft = a.draft as Draft;
  await setAgent(site.id, "editor", "working", `Proofreading "${draft.title}"`, a.id);
  const r = await edit(site, a.facts ?? [], a.research_notes ?? "", draft);
  if (r.approve) {
    const final: Draft = { ...draft, body_md: r.body_md ?? draft.body_md, title: r.title || draft.title, dek: r.dek || draft.dek };
    await setStatus(a.id, "publishing", { draft: final, review: r, title: final.title });
    await log(site.id, "editor", `${w.name} approved "${final.title}" with ${r.score}/10`, "success", a.id);
    await setAgent(site.id, "editor", "idle", `Approved "${final.title}" (${r.score}/10)`, a.id);
  } else if (a.revisions < 2) {
    await sql().query(`UPDATE articles SET revisions = revisions + 1 WHERE id=$1`, [a.id]);
    await setStatus(a.id, "writing", { review: r });
    await log(site.id, "editor", `${w.name} sent "${draft.title}" back (${r.score}/10): ${r.feedback.slice(0, 220)}`, "warn", a.id);
    await setAgent(site.id, "editor", "idle", `Sent "${draft.title}" back for changes (${r.score}/10)`, a.id);
  } else if (r.score >= 6) {
    await setStatus(a.id, "publishing", { review: r });
    await log(site.id, "editor", `${w.name} accepted "${draft.title}" after revisions (${r.score}/10)`, "info", a.id);
    await setAgent(site.id, "editor", "idle", `Accepted "${draft.title}" after revisions`, a.id);
  } else {
    await setStatus(a.id, "rejected", { review: r, error: `Editor: ${r.feedback.slice(0, 400)}` });
    await log(site.id, "editor", `${w.name} rejected "${draft.title}" (${r.score}/10)`, "warn", a.id);
    await setAgent(site.id, "editor", "idle", `Rejected "${draft.title}"`, a.id);
  }
}

async function stepPublish(site: Site, a: ArticleRow) {
  const w = worker(site, "publisher");
  const draft = a.draft as Draft;
  await setAgent(site.id, "publisher", "working", `Preparing "${draft.title}" for the website`, a.id);
  const meta = await prepareForPublishing(site, draft.title, draft.dek, draft.body_md, draft.tags, draft.category);
  // unique slug per site
  let slug = meta.slug || slugify(draft.title) || `story-${a.id}`;
  const taken = await sql().query(`SELECT slug FROM articles WHERE site=$1 AND slug LIKE $2 AND id <> $3`, [site.id, `${slug}%`, a.id]);
  const takenSet = new Set(taken.map((r: any) => r.slug));
  if (takenSet.has(slug)) {
    let n = 2;
    while (takenSet.has(`${slug}-${n}`)) n++;
    slug = `${slug}-${n}`;
  }
  const body = draft.body_md.replace(/\n#+\s*(sources?|references)\b[\s\S]*$/i, "").trim();
  await sql().query(
    `UPDATE articles SET status='published', title=$2, dek=$3, body_md=$4, slug=$5, meta_description=$6, tags=$7, category=$8,
       word_count=$9, seo_title=$10, published_at=now(), updated_at=now(), stage_started_at=now(), attempts=0, error=NULL WHERE id=$1`,
    [a.id, draft.title, draft.dek, body, slug, meta.meta_description, meta.tags, meta.category, body.split(/\s+/).length, meta.seo_title],
  );
  try {
    revalidatePath(`/site/${site.id}`, "layout");
  } catch {
    /* outside a request context */
  }
  await log(site.id, "publisher", `${w.name} published "${draft.title}"`, "success", a.id);
  await setAgent(site.id, "publisher", "idle", `Published "${draft.title}"`, a.id);
}

// ---------- the room's work loop ----------
export interface TickResult {
  site: string;
  steps: string[];
  note?: string;
}

export async function tickSite(site: Site, deadline: number, opts: { force?: boolean } = {}): Promise<TickResult> {
  const out: TickResult = { site: site.id, steps: [] };
  if (!(await acquireLease(site.id, 290))) return { ...out, note: "busy" };
  try {
    const room = (await sql().query(`SELECT paused, run_now FROM rooms WHERE site=$1`, [site.id]))[0];
    let force = Boolean(opts.force || room?.run_now);
    if ((room?.paused || !site.enabled) && !force) return { ...out, note: "paused" };

    // Keep working while there is time left for one more step (~120 s worst case).
    while (Date.now() < deadline - 120_000) {
      const active = (await sql().query(
        `SELECT * FROM articles WHERE site=$1 AND status = ANY($2) ORDER BY id LIMIT 1`,
        [site.id, ACTIVE as unknown as string[]],
      )) as ArticleRow[];
      if (active.length) {
        const a = active[0];
        try {
          if (a.status === "researching") await stepResearch(site, a);
          else if (a.status === "writing") await stepWrite(site, a);
          else if (a.status === "editing") await stepEdit(site, a);
          else if (a.status === "publishing") await stepPublish(site, a);
          out.steps.push(`${a.status}#${a.id}`);
        } catch (e: any) {
          const role: AgentRole = ({ researching: "researcher", writing: "writer", editing: "editor", publishing: "publisher" } as const)[a.status as "writing"];
          const msg = String(e?.message ?? e).slice(0, 400);
          const r = await sql().query(`UPDATE articles SET attempts = attempts + 1, error=$2, updated_at=now() WHERE id=$1 RETURNING attempts`, [a.id, msg]);
          await setAgent(site.id, role, "error", `Problem: ${msg.slice(0, 140)}`, a.id);
          if (Number(r[0].attempts) >= MAX_ATTEMPTS) {
            await sql().query(`UPDATE articles SET status='failed', updated_at=now() WHERE id=$1`, [a.id]);
            await log(site.id, role, `Gave up on "${a.title ?? a.source_title}" after ${MAX_ATTEMPTS} tries: ${msg}`, "error", a.id);
          } else {
            await log(site.id, role, `Step failed, will retry: ${msg}`, "error", a.id);
          }
          out.steps.push(`error:${a.status}#${a.id}`);
          break;
        }
        continue;
      }

      // Nothing in progress: start a new article if a slot is open.
      const c = await todayCounts(site.id);
      const hour = new Date().getUTCHours();
      if (!force) {
        if (room?.paused || !site.enabled) {
          out.note = "paused";
          break;
        }
        if (c.published >= site.postsPerDay) {
          out.note = "daily target reached";
          break;
        }
        if (hour < slotHour(site, c.published)) {
          out.note = `next slot at ${slotHour(site, c.published)}:00 UTC`;
          break;
        }
      }
      if (c.rejected >= MAX_REJECTS_PER_DAY && !force) {
        out.note = "too many rejected stories today";
        break;
      }
      let started = false;
      try {
        started = await stepScout(site);
        out.steps.push(started ? "scouted" : "scout:none");
      } catch (e: any) {
        await setAgent(site.id, "scout", "error", `Problem: ${String(e?.message ?? e).slice(0, 140)}`);
        await log(site.id, "scout", `Scouting failed: ${e?.message ?? e}`, "error");
        out.steps.push("error:scout");
      }
      if (room?.run_now) await sql().query(`UPDATE rooms SET run_now=false WHERE site=$1`, [site.id]);
      // A manual "start now" starts exactly one article; after that the normal schedule applies.
      if (started && force) force = false;
      if (!started) break;
    }
    return out;
  } finally {
    await releaseLease(site.id);
  }
}

/** Coordinator's housekeeping: reset agents stuck as "working" after a crash. */
async function coordinatorSweep() {
  await sql().query(
    `UPDATE agents SET status='idle', activity='Taking a break' WHERE status='working' AND updated_at < now() - interval '10 minutes'`,
  );
}

export async function runAll(opts: { site?: string; force?: boolean; budgetMs?: number } = {}): Promise<TickResult[]> {
  await ensureSchema();
  const deadline = Date.now() + (opts.budgetMs ?? 280_000);
  await setAgent("hq", "coordinator", "working", "Checking on all rooms");
  await coordinatorSweep();
  const sites = opts.site ? [getSite(opts.site)!].filter(Boolean) : SITES;
  const results = await Promise.all(
    sites.map((s) =>
      tickSite(s, deadline, { force: opts.force }).catch(async (e) => {
        await log(s.id, "coordinator", `Room error: ${e?.message ?? e}`, "error").catch(() => {});
        return { site: s.id, steps: [], note: `error: ${e?.message ?? e}` };
      }),
    ),
  );
  const did = results.reduce((n, r) => n + r.steps.length, 0);
  await setAgent("hq", "coordinator", "idle", did ? `Rooms finished ${did} task(s) this round` : "All rooms are on schedule");
  return results;
}

export { ROLES };
