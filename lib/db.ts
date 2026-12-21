import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let _sql: NeonQueryFunction<false, false> | null = null;

export function sql(): NeonQueryFunction<false, false> {
  if (!_sql) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _sql = neon(url);
  }
  return _sql;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS rooms (
     site text PRIMARY KEY,
     paused boolean NOT NULL DEFAULT false,
     lease_until timestamptz,
     run_now boolean NOT NULL DEFAULT false,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS articles (
     id serial PRIMARY KEY,
     site text NOT NULL,
     status text NOT NULL,
     source_url text,
     source_title text,
     source_name text,
     source_summary text,
     angle text,
     kind text,
     facts jsonb,
     research_notes text,
     draft jsonb,
     review jsonb,
     revisions int NOT NULL DEFAULT 0,
     attempts int NOT NULL DEFAULT 0,
     seo_title text,
     title text,
     slug text,
     dek text,
     body_md text,
     meta_description text,
     tags text[] NOT NULL DEFAULT '{}',
     category text,
     word_count int,
     sources jsonb,
     error text,
     stage_started_at timestamptz NOT NULL DEFAULT now(),
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     published_at timestamptz
   )`,
  `ALTER TABLE articles ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0`,
  `ALTER TABLE articles ADD COLUMN IF NOT EXISTS seo_title text`,
  `ALTER TABLE articles ADD COLUMN IF NOT EXISTS source_content text`,
  `CREATE UNIQUE INDEX IF NOT EXISTS articles_site_slug ON articles(site, slug) WHERE slug IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS articles_site_status ON articles(site, status)`,
  `CREATE INDEX IF NOT EXISTS articles_site_published ON articles(site, published_at DESC) WHERE status = 'published'`,
  `CREATE INDEX IF NOT EXISTS articles_source ON articles(site, source_url)`,
  `CREATE TABLE IF NOT EXISTS agents (
     site text NOT NULL,
     role text NOT NULL,
     status text NOT NULL DEFAULT 'idle',
     activity text,
     article_id int,
     updated_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (site, role)
   )`,
  `CREATE TABLE IF NOT EXISTS activity (
     id bigserial PRIMARY KEY,
     site text NOT NULL,
     role text NOT NULL,
     message text NOT NULL,
     level text NOT NULL DEFAULT 'info',
     article_id int,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS activity_created ON activity(created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS briefs (
     site text NOT NULL,
     day date NOT NULL,
     brief text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (site, day)
   )`,
];

let schemaReady: Promise<void> | null = null;

/** Creates the tables on first use (idempotent). */
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const db = sql();
      for (const stmt of SCHEMA) await db.query(stmt);
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

export interface ArticleRow {
  id: number;
  site: string;
  status: string;
  source_url: string | null;
  source_title: string | null;
  source_name: string | null;
  source_summary: string | null;
  source_content: string | null;
  angle: string | null;
  kind: string | null;
  facts: string[] | null;
  research_notes: string | null;
  draft: { title: string; dek: string; body_md: string; category?: string; tags?: string[] } | null;
  review: { score: number; approve: boolean; feedback: string; issues?: string[] } | null;
  revisions: number;
  attempts: number;
  seo_title: string | null;
  title: string | null;
  slug: string | null;
  dek: string | null;
  body_md: string | null;
  meta_description: string | null;
  tags: string[];
  category: string | null;
  word_count: number | null;
  sources: { name: string; url: string }[] | null;
  error: string | null;
  stage_started_at: string;
  created_at: string;
  updated_at: string;
  published_at: string | null;
}
