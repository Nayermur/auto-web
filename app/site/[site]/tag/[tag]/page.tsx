import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { byTag, siteBase, slugPart } from "@/lib/content";
import { getSite } from "@/lib/sites";
import { Card } from "../../../components";

export const revalidate = 300;
type Params = Promise<{ site: string; tag: string }>;
const label = (t: string) => decodeURIComponent(t).replace(/-/g, " ");

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: label((await params).tag), robots: { index: false } };
}

export default async function TagPage({ params }: { params: Params }) {
  const { site: id, tag } = await params;
  const site = getSite(id);
  if (!site) notFound();
  const [base, items] = await Promise.all([siteBase(site), byTag(site.id, decodeURIComponent(tag).toLowerCase())]);
  return (
    <section>
      <h1 className="page-title">{items[0]?.tags.find((t) => slugPart(t) === decodeURIComponent(tag).toLowerCase()) ?? label(tag)}</h1>
      {items.length ? (
        <div className="grid">{items.map((a) => <Card key={a.id} site={site} a={a} base={base} />)}</div>
      ) : (
        <p className="muted">No stories with this tag yet.</p>
      )}
    </section>
  );
}
