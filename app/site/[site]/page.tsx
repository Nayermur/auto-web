import { notFound } from "next/navigation";
import { latest, siteBase } from "@/lib/content";
import { getSite } from "@/lib/sites";
import { Card, Empty } from "../components";

export const revalidate = 300;

export default async function Home({ params }: { params: Promise<{ site: string }> }) {
  const site = getSite((await params).site);
  if (!site) notFound();
  const [base, items] = await Promise.all([siteBase(site), latest(site.id, 25)]);
  if (!items.length) return <Empty site={site} />;
  const [lead, ...rest] = items;
  const side = rest.slice(0, 3);
  const grid = rest.slice(3);
  return (
    <>
      <h1 className="sr-only">{site.name}: {site.tagline}</h1>
      <section className="top">
        <Card site={site} a={lead} base={base} size="lg" />
        <div className="top-side">
          <h2 className="section-label">Latest</h2>
          {side.map((a) => <Card key={a.id} site={site} a={a} base={base} size="sm" />)}
        </div>
      </section>
      {grid.length > 0 && (
        <section>
          <h2 className="section-label">More stories</h2>
          <div className="grid">
            {grid.map((a) => <Card key={a.id} site={site} a={a} base={base} />)}
          </div>
        </section>
      )}
    </>
  );
}
