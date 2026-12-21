import { headers } from "next/headers";
import { ensureSchema, sql, type ArticleRow } from "./db";
import { type Site } from "./sites";

export type Article = Pick<
  ArticleRow,
  "id" | "site" | "title" | "slug" | "dek" | "body_md" | "meta_description" | "tags" | "category" | "word_count" | "sources" | "published_at" | "seo_title"
>;

const COLS = `id, site, title, slug, dek, body_md, meta_description, tags, category, word_count, sources, published_at, seo_title`;
const LIST_COLS = `id, site, title, slug, dek, NULL::text AS body_md, meta_description, tags, category, word_count, NULL::jsonb AS sources, published_at, seo_title`;

async function q(text: string, params: unknown[]): Promise<Article[]> {
  try {
    await ensureSchema();
    return (await sql().query(text, params)) as Article[];
  } catch (e) {
    console.error("content query failed", e);
    return [];
  }
}

export function latest(site: string, limit = 20, offset = 0) {
  return q(`SELECT ${LIST_COLS} FROM articles WHERE site=$1 AND status='published' ORDER BY published_at DESC LIMIT $2 OFFSET $3`, [site, limit, offset]);
}

export async function bySlug(site: string, slug: string): Promise<Article | null> {
  const rows = await q(`SELECT ${COLS} FROM articles WHERE site=$1 AND slug=$2 AND status='published'`, [site, slug]);
  return rows[0] ?? null;
}

export function byCategory(site: string, category: string, limit = 30) {
  return q(`SELECT ${LIST_COLS} FROM articles WHERE site=$1 AND status='published' AND lower(category)=lower($2) ORDER BY published_at DESC LIMIT $3`, [site, category, limit]);
}

export function byTag(site: string, tag: string, limit = 30) {
  return q(
    `SELECT ${LIST_COLS} FROM articles WHERE site=$1 AND status='published' AND EXISTS (SELECT 1 FROM unnest(tags) t WHERE trim(both '-' from regexp_replace(lower(t), '[^a-z0-9]+', '-', 'g')) = $2) ORDER BY published_at DESC LIMIT $3`,
    [site, tag, limit],
  );
}

export function related(site: string, a: Article, limit = 3) {
  return q(
    `SELECT ${LIST_COLS} FROM articles WHERE site=$1 AND status='published' AND id <> $2
     ORDER BY (SELECT count(*) FROM unnest(tags) t WHERE t = ANY($3)) DESC, (category = $4) DESC, published_at DESC LIMIT $5`,
    [site, a.id, a.tags ?? [], a.category ?? "", limit],
  );
}

export function allForSitemap(site: string) {
  return q(`SELECT ${LIST_COLS} FROM articles WHERE site=$1 AND status='published' ORDER BY published_at DESC LIMIT 5000`, [site]);
}

/** Link prefix: "" on the site's own domain, "/site/<id>" when previewed on the project URL. */
export async function siteBase(site: Site): Promise<string> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase().split(":")[0];
  return site.domains.includes(host) ? "" : `/site/${site.id}`;
}

export function slugPart(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function readingMinutes(words: number | null): number {
  return Math.max(1, Math.round((words ?? 600) / 220));
}

export function fmtDate(d: string | Date | null): string {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
