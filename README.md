# Auto-Web

An autonomous newsroom company: four rooms, five workers each, one website per room.
The workers find stories, research them, write, edit and publish English articles every day.
The private office dashboard shows every room live.

| Room | Website |
|---|---|
| Game | NullNest · nullnest.com |
| Anime | Machmari · machmari.site |
| Cinema | Reelhouse · cinema.nullnest.com |
| Food | Plateful · food.nullnest.com |

See [docs/PRD.md](docs/PRD.md) for the full design.

## How it runs
- Next.js on Vercel, Neon Postgres (`DATABASE_URL`).
- `/api/cron` (Vercel Cron, protected by `CRON_SECRET`) advances every room's pipeline:
  Scout → Researcher → Writer ⇄ Editor → Publisher.
- The office dashboard is at the root of the Vercel project URL (behind Vercel login).
- Language model: `GEMINI_API_KEY` (free tier) if set, otherwise Vercel AI Gateway.

## Configuration
Everything about a site (brand, domains, colours, feeds, workers, posts per day) is in `lib/sites.ts`.
To move Cinema or Food to its own domain: add the domain to the Vercel project and put it first in
that site's `domains` list. The old subdomain will redirect to it.

## Local development
```
npm install
cp .env.example .env.local   # fill DATABASE_URL and a model key
npm run dev
```
Open `http://localhost:3000` for the office and `http://localhost:3000/site/game` to preview a site.
