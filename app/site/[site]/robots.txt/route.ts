import { getSite, primaryUrl } from "@/lib/sites";

export async function GET(_req: Request, { params }: { params: Promise<{ site: string }> }) {
  const site = getSite((await params).site);
  if (!site) return new Response("Not found", { status: 404 });
  return new Response(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${primaryUrl(site)}/sitemap.xml\n`, {
    headers: { "Content-Type": "text/plain" },
  });
}
