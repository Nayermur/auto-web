# Auto-Web: an autonomous newsroom company

## 1. Goal
A "company" of AI workers that runs four English article websites by itself. Each website has its own
room with five workers who research, write, proofread and publish 1–2 articles every day, with no human
approval step. The owner watches everything from a pixel-art office dashboard.

## 2. Rooms and websites
| Room | Site brand | Address now | Status |
|---|---|---|---|
| Game | NullNest | nullnest.com | live |
| Anime | Machmari | machmari.site | live |
| Cinema | Reelhouse | cinema.nullnest.com (temporary) | live, moves to its own domain later |
| Food | Plateful | food.nullnest.com (temporary) | live, moves to its own domain later |

All four sites run from one codebase and one Vercel project. The host name decides which site is shown.
Adding a new domain later = add the domain to the Vercel project + set it as the site's primary domain in
`lib/sites.ts`; the old subdomain then redirects (301) to the new domain.

## 3. Workers
One company-level **Coordinator** plus five workers per room (20 workers):

| Role | Job |
|---|---|
| Scout | Reads the room's news feeds, removes duplicates and already-covered stories, picks the best story and the angle. |
| Researcher | Downloads the source article, extracts only facts the source states, rejects thin/ad/rumour-only items. |
| Writer | Writes an original 600–1,100 word English article from the verified facts (markdown, H2 sections). |
| Editor | Scores 1–10, checks facts against the research, style, clickbait and spelling; sends back for revision (max 2) or copy-edits and approves. |
| Publisher | Writes SEO title, slug, meta description, tags, category; publishes the article and its generated cover image. |
| Coordinator (HQ) | Each morning writes a short daily brief for each room (what to focus on, what to avoid repeating), watches for stuck work and restarts it. |

Worker personas (names, looks) exist only in the office dashboard. Public articles are credited to the
site's newsroom ("NullNest Newsroom"), never to a person, model or tool.

## 4. Daily rhythm
- Each room has a daily target (default 2) and publishing slots spread through the day (staggered per room).
- A scheduler tick runs every few minutes. Each tick advances every room by one or more pipeline steps
  (within a time budget), so work is visible step by step in the office.
- Stage flow: `scouting → researching → writing → editing → (writing ↔ editing) → publishing → published`.
  Failures move the article to `rejected`/`failed` with a reason; the room then scouts another story
  (max 4 rejects per room per day).
- Stuck work (stage older than 20 minutes with no progress) is reset by the Coordinator.

## 5. Content rules
- English only. Original wording: never copy sentences from the source.
- Only facts present in the research; rumours/leaks labelled as such.
- Every article ends with a "Sources" section linking the original reporting.
- No mention of AI, models, tools, the team or how the article was made.
- Covers: generated typographic cover images per site theme (no copyrighted pictures).

## 6. Public website features
Home (lead story + latest grid), article page (cover, title, dek, date, reading time, body, tags,
sources, related articles), tag/category listing, About page, RSS feed, sitemap.xml, robots.txt,
Open Graph/Twitter meta, JSON-LD NewsArticle. Responsive, fast, server-rendered and cached.

## 7. Office dashboard
Private (served on the Vercel project URL, behind Vercel login). Shows:
- Company floor: the four rooms as pixel-art isometric offices; workers sit and type while working and
  wander around (coffee, water cooler, sofa) while idle. HQ desk with the Coordinator.
- Per room: each worker's live status and current task, the article in progress and its stage,
  today's count vs target, latest published articles with links, recent activity log, errors.
- Controls: run a room now, pause/resume a room.

## 8. Technical design
- Next.js (App Router) on Vercel; one project `auto-web`.
- Neon Postgres (`DATABASE_URL`) via `@neondatabase/serverless`.
- Tables: `rooms`, `articles`, `agents`, `activity`, `briefs`.
- LLM: Gemini API (free tier) when `GEMINI_API_KEY` is set; otherwise Vercel AI Gateway
  (`AI_GATEWAY_API_KEY` or the deployment's OIDC token). Model configurable with `LLM_MODEL`.
- Scheduler: Vercel Cron → `/api/cron` (protected by `CRON_SECRET`). An external timer can call the same
  endpoint if the plan limits cron frequency.
- Concurrency: per-room lease row in `rooms` so overlapping ticks never work on the same room.

## 9. What was reused from earlier projects
- From `guideu-autolab`: the agent pipeline idea (Scout → Verifier → Writer ⇄ Critic → Designer),
  prompt rules (facts only, revision loop, strict critic), RSS parsing and article text extraction,
  LLM JSON helpers with retry/fallback, and the isometric pixel-art office renderer.
- Not reused: Instagram, Telegram, image posters, GitHub-Actions-as-database, multi-tenant login.

## 10. Later
New domains for Cinema and Food; per-site analytics; newsletter; image sourcing with proper licences.
