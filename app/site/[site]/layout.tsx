import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import { siteBase, slugPart } from "@/lib/content";
import { getSite, primaryUrl } from "@/lib/sites";
import "../site.css";

type Params = Promise<{ site: string }>;

const FONTS: Record<string, string> = {
  game: "family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600",
  anime: "family=Zen+Maru+Gothic:wght@500;700&family=Nunito:wght@400;600;700",
  cinema: "family=Playfair+Display:wght@600;800&family=Source+Serif+4:opsz,wght@8..60,400;8..60,600",
  food: "family=Fraunces:opsz,wght@9..144,600;9..144,800&family=Lora:wght@400;600",
};

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const site = getSite((await params).site);
  if (!site) return {};
  return {
    metadataBase: new URL(primaryUrl(site)),
    title: { default: `${site.name} | ${site.tagline}`, template: `%s | ${site.name}` },
    description: site.description,
    alternates: { types: { "application/rss+xml": `${primaryUrl(site)}/rss.xml` } },
    openGraph: { siteName: site.name, type: "website" },
    twitter: { card: "summary_large_image" },
  };
}

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Params }) {
  const site = getSite((await params).site);
  if (!site) notFound();
  const base = await siteBase(site);
  const t = site.theme;
  const vars = {
    "--bg": t.bg,
    "--surface": t.surface,
    "--text": t.text,
    "--muted": t.muted,
    "--accent": t.accent,
    "--accent2": t.accent2,
    "--heading": t.headingFont,
    "--body": t.bodyFont,
    "--line": t.dark ? "rgba(255,255,255,.09)" : "rgba(0,0,0,.08)",
    "--on-accent": t.dark ? "#0b0b0b" : "#ffffff",
  } as CSSProperties;
  return (
    <div className={`site site-${site.id}`} style={vars}>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?${FONTS[site.id]}&display=swap`} />
      <header className="masthead">
        <div className="wrap masthead-row">
          <a className="brand" href={`${base}/`}>
            <span className="brand-mark" aria-hidden>{site.name[0]}</span>
            <span className="brand-name">{site.name}</span>
          </a>
          <nav className="nav" aria-label="Sections">
            {site.categories.map((c) => (
              <a key={c} href={`${base}/category/${slugPart(c)}`}>{c}</a>
            ))}
          </nav>
        </div>
      </header>
      <main className="wrap">{children}</main>
      <footer className="footer">
        <div className="wrap footer-row">
          <div>
            <div className="brand-name">{site.name}</div>
            <p className="muted">{site.tagline}</p>
          </div>
          <div className="footer-links">
            <a href={`${base}/about`}>About</a>
            <a href={`${base}/rss.xml`}>RSS</a>
            <span className="muted">© {new Date().getUTCFullYear()} {site.name}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
