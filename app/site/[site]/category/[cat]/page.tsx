import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { byCategory, siteBase, slugPart } from "@/lib/content";
import { getSite } from "@/lib/sites";
import { Card } from "../../../components";

export const revalidate = 300;
type Params = Promise<{ site: string; cat: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { site: id, cat } = await params;
  const name = getSite(id)?.categories.find((c) => slugPart(c) === cat);
  return name ? { title: name } : {};
}

export default async function CategoryPage({ params }: { params: Params }) {
  const { site: id, cat } = await params;
  const site = getSite(id);
  const name = site?.categories.find((c) => slugPart(c) === cat);
  if (!site || !name) notFound();
  const [base, items] = await Promise.all([siteBase(site), byCategory(site.id, name)]);
  return (
    <section>
      <h1 className="page-title">{name}</h1>
      {items.length ? (
        <div className="grid">{items.map((a) => <Card key={a.id} site={site} a={a} base={base} />)}</div>
      ) : (
        <p className="muted">No stories in this section yet.</p>
      )}
    </section>
  );
}
