import { ImageResponse } from "next/og";
import { ensureSchema, sql } from "@/lib/db";
import { getSite } from "@/lib/sites";

export const revalidate = 86400;

const SYMBOLS: Record<string, string[]> = {
  game: ["▲", "●", "■", "✚", "◆"],
  anime: ["✿", "★", "❀", "☾", "✦"],
  cinema: ["◉", "▶", "✦", "◐", "★"],
  food: ["●", "◗", "✿", "◆", "❋"],
};

export async function GET(_req: Request, { params }: { params: Promise<{ site: string; id: string }> }) {
  const { site: siteId, id } = await params;
  const site = getSite(siteId);
  const n = Number(id);
  if (!site || !Number.isInteger(n)) return new Response("Not found", { status: 404 });
  await ensureSchema();
  const rows = await sql().query(`SELECT title, category FROM articles WHERE id=$1 AND site=$2 AND status='published'`, [n, site.id]);
  if (!rows.length) return new Response("Not found", { status: 404 });
  const { title, category } = rows[0] as { title: string; category: string | null };
  const t = site.theme;
  const v = n % 4;
  const sym = SYMBOLS[site.id] ?? ["●"];
  const fg = t.dark ? "#ffffff" : t.text;
  const bg = t.dark ? t.bg : t.surface;
  const size = title.length > 90 ? 52 : title.length > 60 ? 60 : 70;
  const angle = [135, 160, 200, 110][v];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: `linear-gradient(${angle}deg, ${bg} 0%, ${bg} 45%, ${t.accent2} 160%)`,
          color: fg,
          position: "relative",
          fontFamily: "sans-serif",
        }}
      >
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              display: "flex",
              left: `${(n * 37 + i * 173) % 1100}px`,
              top: `${(n * 53 + i * 97) % 560}px`,
              fontSize: 40 + ((n + i * 7) % 5) * 28,
              color: i % 2 ? t.accent : t.accent2,
              opacity: 0.16,
            }}
          >
            {sym[(n + i) % sym.length]}
          </div>
        ))}
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ display: "flex", width: 58, height: 58, borderRadius: 12, background: t.accent, color: t.dark ? "#0b0b0b" : "#fff", alignItems: "center", justifyContent: "center", fontSize: 34, fontWeight: 800 }}>
            {site.name[0]}
          </div>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 800 }}>{site.name}</div>
          {category && (
            <div style={{ display: "flex", marginLeft: 18, padding: "8px 20px", borderRadius: 999, border: `3px solid ${t.accent}`, color: t.accent, fontSize: 24, fontWeight: 700, textTransform: "uppercase", letterSpacing: 3 }}>
              {category}
            </div>
          )}
        </div>
        <div style={{ display: "flex", fontSize: size, fontWeight: 800, lineHeight: 1.12, letterSpacing: -1, maxWidth: 1040 }}>{title}</div>
        <div style={{ display: "flex", height: 10, width: 220, background: t.accent, borderRadius: 6 }} />
      </div>
    ),
    { width: 1200, height: 630, headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800" } },
  );
}
