import type { Article } from "@/lib/content";
import { fmtDate, readingMinutes, slugPart } from "@/lib/content";
import type { Site } from "@/lib/sites";

export function cover(site: Site, a: Article) {
  return `/api/cover/${site.id}/${a.id}`;
}

export function Card({ site, a, base, size = "md" }: { site: Site; a: Article; base: string; size?: "lg" | "md" | "sm" }) {
  const href = `${base}/article/${a.slug}`;
  return (
    <article className={`card card-${size}`}>
      <a href={href} className="card-img" tabIndex={-1} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover(site, a)} alt="" loading={size === "lg" ? "eager" : "lazy"} width={1200} height={630} />
      </a>
      <div className="card-body">
        {a.category && (
          <a className="kicker" href={`${base}/category/${slugPart(a.category)}`}>{a.category}</a>
        )}
        <h2 className="card-title"><a href={href}>{a.title}</a></h2>
        {size !== "sm" && a.dek && <p className="card-dek">{a.dek}</p>}
        <p className="meta">{fmtDate(a.published_at)} · {readingMinutes(a.word_count)} min read</p>
      </div>
    </article>
  );
}

export function Empty({ site }: { site: Site }) {
  return (
    <section className="empty">
      <h1>{site.name}</h1>
      <p>{site.description}</p>
      <p className="muted">The first stories are on their way. Check back soon.</p>
    </section>
  );
}
