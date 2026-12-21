import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { bySlug, fmtDate, readingMinutes, related, siteBase, slugPart } from "@/lib/content";
import { renderMarkdown } from "@/lib/markdown";
import { getSite, primaryUrl } from "@/lib/sites";
import { Card, cover } from "../../../components";

export const revalidate = 300;
type Params = Promise<{ site: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { site: id, slug } = await params;
  const site = getSite(id);
  if (!site) return {};
  const a = await bySlug(site.id, slug);
  if (!a) return {};
  const url = `${primaryUrl(site)}/article/${a.slug}`;
  const image = `${primaryUrl(site)}${cover(site, a)}`;
  return {
    title: a.seo_title || a.title!,
    description: a.meta_description || a.dek || undefined,
    alternates: { canonical: url },
    keywords: a.tags,
    openGraph: { type: "article", url, title: a.title!, description: a.dek ?? undefined, images: [image], publishedTime: a.published_at ?? undefined, section: a.category ?? undefined, tags: a.tags },
    twitter: { card: "summary_large_image", title: a.title!, description: a.dek ?? undefined, images: [image] },
  };
}

export default async function ArticlePage({ params }: { params: Params }) {
  const { site: id, slug } = await params;
  const site = getSite(id);
  if (!site) notFound();
  const a = await bySlug(site.id, slug);
  if (!a) notFound();
  const [base, more] = await Promise.all([siteBase(site), related(site.id, a)]);
  const html = renderMarkdown(a.body_md ?? "");
  const url = `${primaryUrl(site)}/article/${a.slug}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: a.title,
    description: a.meta_description || a.dek,
    image: [`${primaryUrl(site)}${cover(site, a)}`],
    datePublished: a.published_at,
    dateModified: a.published_at,
    mainEntityOfPage: url,
    articleSection: a.category,
    keywords: a.tags?.join(", "),
    author: { "@type": "Organization", name: `${site.name} Newsroom`, url: primaryUrl(site) },
    publisher: { "@type": "Organization", name: site.name, url: primaryUrl(site) },
  };
  return (
    <article className="post">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <header className="post-head">
        {a.category && <a className="kicker" href={`${base}/category/${slugPart(a.category)}`}>{a.category}</a>}
        <h1 className="post-title">{a.title}</h1>
        {a.dek && <p className="post-dek">{a.dek}</p>}
        <p className="meta">
          By {site.name} Newsroom · <time dateTime={a.published_at ?? undefined}>{fmtDate(a.published_at)}</time> · {readingMinutes(a.word_count)} min read
        </p>
      </header>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="post-cover" src={cover(site, a)} alt="" width={1200} height={630} />
      <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
      {a.sources && a.sources.length > 0 && (
        <aside className="sources">
          <h2>Sources</h2>
          <ul>
            {a.sources.map((s) => (
              <li key={s.url}><a href={s.url} rel="nofollow noopener" target="_blank">{s.name}</a></li>
            ))}
          </ul>
        </aside>
      )}
      {a.tags?.length > 0 && (
        <div className="tags">
          {a.tags.map((t) => <a key={t} className="tag" href={`${base}/tag/${slugPart(t)}`}>{t}</a>)}
        </div>
      )}
      {more.length > 0 && (
        <section className="related">
          <h2 className="section-label">Read next</h2>
          <div className="grid grid-3">{more.map((r) => <Card key={r.id} site={site} a={r} base={base} />)}</div>
        </section>
      )}
    </article>
  );
}
