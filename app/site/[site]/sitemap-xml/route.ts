import { allForSitemap, slugPart } from "@/lib/content";
import { getSite, primaryUrl } from "@/lib/sites";

export const revalidate = 600;

export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const site = getSite((await params).site);
  if (!site) return new Response("Not found", { status: 404 });
  const root = primaryUrl(site);
  const items = await allForSitemap(site.id);
  const urls = [
    `<url><loc>${root}/</loc><changefreq>hourly</changefreq></url>`,
    `<url><loc>${root}/about</loc></url>`,
    ...site.categories.map((c) => `<url><loc>${root}/category/${slugPart(c)}</loc><changefreq>daily</changefreq></url>`),
    ...items.map((a) => `<url><loc>${root}/article/${a.slug}</loc><lastmod>${new Date(a.published_at!).toISOString()}</lastmod></url>`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
