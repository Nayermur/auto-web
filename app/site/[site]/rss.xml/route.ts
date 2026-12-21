import { latest } from "@/lib/content";
import { getSite, primaryUrl } from "@/lib/sites";

export const revalidate = 600;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const site = getSite((await params).site);
  if (!site) return new Response("Not found", { status: 404 });
  const root = primaryUrl(site);
  const items = await latest(site.id, 30);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>${esc(site.name)}</title><link>${root}</link><description>${esc(site.description)}</description><language>en</language>
${items
  .map(
    (a) => `<item><title>${esc(a.title ?? "")}</title><link>${root}/article/${a.slug}</link><guid>${root}/article/${a.slug}</guid><pubDate>${new Date(a.published_at!).toUTCString()}</pubDate>${a.category ? `<category>${esc(a.category)}</category>` : ""}<description>${esc(a.dek ?? "")}</description></item>`,
  )
  .join("\n")}
</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
