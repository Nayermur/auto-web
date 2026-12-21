import { XMLParser } from "fast-xml-parser";
import type { Site, Source } from "./sites";
import { FOOD_TOPICS, isWikipedia, wikipediaItems, wikipediaText } from "./wikipedia";

export interface FeedItem {
  title: string;
  link: string;
  summary: string;
  published?: string;
  feed: string;
  /** Full text when the feed carries the whole article (content:encoded). */
  content?: string;
}

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<(br|\/p|\/h\d|\/li)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

const text = (v: any): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : v?.["#text"] ?? "");
const toArray = (x: any) => (Array.isArray(x) ? x : x ? [x] : []);

export function parseFeed(xml: string, feedName: string): FeedItem[] {
  const doc = parser.parse(xml);
  const rss = toArray(doc?.rss?.channel?.item ?? doc?.["rdf:RDF"]?.item).map((it: any) => ({
    title: stripHtml(text(it.title)),
    link: text(it.link) || text(it.guid),
    summary: stripHtml(text(it.description) || text(it["content:encoded"])).slice(0, 700),
    published: it.pubDate ?? it["dc:date"],
    feed: feedName,
    content: stripHtml(text(it["content:encoded"])).slice(0, 12_000) || undefined,
  }));
  const atom = toArray(doc?.feed?.entry).map((it: any) => {
    const links = toArray(it.link);
    const link = links.find((l: any) => l["@rel"] === "alternate" || !l["@rel"])?.["@href"] ?? links[0]?.["@href"] ?? "";
    return {
      title: stripHtml(text(it.title)),
      link,
      summary: stripHtml(text(it.summary) || text(it.content)).slice(0, 700),
      published: it.published ?? it.updated,
      feed: feedName,
      content: stripHtml(text(it.content)).slice(0, 12_000) || undefined,
    };
  });
  return [...rss, ...atom].filter((i) => i.title && /^https?:\/\//.test(i.link));
}

async function fetchFeed(src: Source): Promise<FeedItem[]> {
  const res = await fetch(src.url, {
    headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  let items = parseFeed(await res.text(), src.name);
  if (src.filter) {
    const re = new RegExp(src.filter, "i");
    items = items.filter((i) => re.test(`${i.title} ${i.summary}`));
  }
  return items;
}

/** Fresh items from all of a site's feeds, newest first, deduplicated by title. */
export async function fetchSiteItems(site: Site, used: Set<string> = new Set(), maxAgeHours = 72): Promise<{ items: FeedItem[]; errors: string[] }> {
  const errors: string[] = [];
  const results = await Promise.all(
    site.sources.map(async (s) => {
      try {
        if (s.url === "wikipedia:food") return await wikipediaItems(FOOD_TOPICS, used);
        return await fetchFeed(s);
      } catch (e: any) {
        errors.push(`${s.name}: ${e.message}`);
        return [];
      }
    }),
  );
  const cutoff = Date.now() - maxAgeHours * 3600_000;
  const seen = new Set<string>();
  const items = results
    .flat()
    .filter((i) => {
      const t = i.published ? Date.parse(i.published) : NaN;
      if (!Number.isNaN(t) && t < cutoff) return false;
      const key = i.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (Date.parse(b.published ?? "") || 0) - (Date.parse(a.published ?? "") || 0));
  return { items, errors };
}

/** Downloads a page and returns its readable article text (best effort). */
export async function fetchArticleText(url: string): Promise<string> {
  if (isWikipedia(url)) return wikipediaText(url);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return "";
    const html = await res.text();
    const article = html.match(/<article[\s\S]*?<\/article>/i)?.[0];
    // Prefer paragraphs: they hold the story and skip menus and related links.
    const scope = article ?? html;
    const paras = [...scope.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => stripHtml(m[1]))
      .filter((p) => p.length > 60);
    const body = paras.length >= 3 ? paras.join("\n") : stripHtml(scope);
    return body.slice(0, 12_000);
  } catch {
    return "";
  }
}
