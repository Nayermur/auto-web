import { generateJson } from "./llm";
import { worker, type AgentRole, type Site } from "./sites";
import type { FeedItem } from "./sources";

function persona(site: Site, role: AgentRole, job: string): string {
  const w = worker(site, role);
  return [
    `You are ${w.name}, the ${w.title} in the newsroom of "${site.name}", an English-language website about ${site.topic}.`,
    `Audience: ${site.audience}.`,
    `House voice: ${site.voice}`,
    `Articles are published automatically under the byline "${site.name} Newsroom", so accuracy is your responsibility.`,
    job,
  ].join("\n");
}

// ---------- Coordinator ----------
export async function dailyBrief(site: Site, recentTitles: string[]): Promise<string> {
  const res = await generateJson<{ brief: string }>({
    system: `You are Nadia, the Coordinator of a small media company that runs several websites. Each morning you give each newsroom a short brief.`,
    prompt: `Website: ${site.name} (${site.topic}). Audience: ${site.audience}.\nCategories: ${site.categories.join(", ")}.\nRecently published titles:\n${recentTitles.map((t) => `- ${t}`).join("\n") || "(none yet: this is a new site)"}\n\nWrite today's brief for the team in 2-4 short sentences: which kinds of stories to prioritise today, which categories are under-covered, and which recent topics to avoid repeating. Return JSON: {"brief":"..."}`,
    temperature: 0.6,
  });
  return String(res.brief ?? "").slice(0, 800) || "Cover the most important fresh stories for our readers; avoid repeating recent topics.";
}

// ---------- Scout ----------
export interface Pick {
  index: number;
  angle: string;
  kind: "news" | "feature";
  why: string;
}

export async function scout(site: Site, items: FeedItem[], recentTitles: string[], brief: string): Promise<Pick | null> {
  const list = items
    .slice(0, 70)
    .map((it, i) => `${i}. [${it.feed}] ${it.title}\n   ${it.summary.replace(/\n/g, " ").slice(0, 240)}`)
    .join("\n");
  const res = await generateJson<any>({
    system: persona(
      site,
      "scout",
      "Your job: pick the ONE story most worth a full article on our site right now. Prefer fresh, important, genuinely useful stories with enough substance for 600+ words. Avoid: anything already covered recently (same subject, even if worded differently), deals/sales/ads, sponsored posts, quizzes, pure opinion pieces, reviews, first-person essays, memoirs, personal columns, recipes, listicles and buying guides from other sites (rewriting those would only copy someone else's work), gossip about private lives, and graphic violence. Encyclopedia topics (Wikipedia) are good for evergreen features. If two feeds cover the same story, that's a sign it matters.",
    ),
    prompt: `Today's brief from the Coordinator: ${brief}\n\nRecently published on our site (do NOT repeat these subjects):\n${recentTitles.map((t) => `- ${t}`).join("\n") || "(none)"}\n\nCandidates:\n${list}\n\nReturn JSON: {"index":<number from the list>,"angle":"<one sentence: the angle of OUR article>","kind":"news"|"feature","why":"<why our readers will care>"}. If nothing is suitable return {"index":-1}.`,
    temperature: 0.4,
  });
  const v = Array.isArray(res) ? res[0] : res?.pick ?? res;
  const index = Number(v?.index);
  if (!Number.isInteger(index) || !items[index]) return null;
  return { index, angle: String(v.angle ?? ""), kind: v.kind === "feature" ? "feature" : "news", why: String(v.why ?? "") };
}

// ---------- Researcher ----------
export interface Research {
  verdict: "pass" | "fail";
  facts: string[];
  context: string;
  concerns: string;
}

export async function research(site: Site, item: { title: string; feed: string; link: string; summary: string }, articleText: string): Promise<Research> {
  const source = articleText.length > 400 ? articleText : `${item.summary}\n(Only the feed summary was available.)`;
  const res = await generateJson<Research>({
    system: persona(
      site,
      "researcher",
      "Your job: read the source and extract the facts our writer may use. Extract ONLY what the source text states: names, titles, dates, numbers, platforms, quotes (with who said them), what happened and what happens next. Never add outside knowledge. Mark rumours, leaks and reports as such inside the fact (e.g. 'According to a report by X, ...'). For encyclopedia sources (Wikipedia), extract facts for a feature: origin, history, regional variations, ingredients, technique, cultural role, interesting specifics. Fail the story if it is a first-person essay, memoir, personal column, review or recipe from another site (our article would just retell someone else's work), if the source is too thin for a 600-word article, is an ad/sponsored post/deal, is behind a paywall stub, or the headline is not supported by the text.",
    ),
    prompt: `Headline: ${item.title}\nPublication: ${item.feed}\nLink: ${item.link}\n\nSource text:\n"""${source.slice(0, 11_000)}"""\n\nReturn JSON: {"verdict":"pass"|"fail","facts":["<one fact per item, specific>", "..."],"context":"<2-3 sentences of background that the source itself gives, or empty>","concerns":"<what is uncertain or why it fails, or empty>"}. When passing give 6 to 14 facts.`,
    temperature: 0.1,
  });
  return {
    verdict: res?.verdict === "pass" ? "pass" : "fail",
    facts: Array.isArray(res?.facts) ? res.facts.map(String).filter(Boolean) : [],
    context: String(res?.context ?? ""),
    concerns: String(res?.concerns ?? ""),
  };
}

// ---------- Writer ----------
export interface Draft {
  title: string;
  dek: string;
  body_md: string;
  category: string;
  tags: string[];
}

export async function write(
  site: Site,
  input: { headline: string; sourceName: string; angle: string; kind: string; facts: string[]; context: string; brief: string },
  revision?: { previous: Draft; feedback: string },
): Promise<Draft> {
  const rev = revision
    ? `\n\nTHIS IS A REVISION. Your previous draft:\nTITLE: ${revision.previous.title}\nDEK: ${revision.previous.dek}\nBODY:\n${revision.previous.body_md}\n\nThe editor asks you to fix:\n${revision.feedback}\nRewrite the full article with every fix applied.`
    : "";
  const ask = (extra = "") => generateJson<any>({
    system: persona(
      site,
      "writer",
      `Your job: write an original English article for our website. Rules:
- Use ONLY the verified facts and context given. Never invent names, numbers, dates, prices, quotes or details. If something is unknown, don't guess.
- Write in your own words; do not copy sentences from the source.
- Structure: a strong opening paragraph that gives the news (who/what/when), then 3-5 sections with short "## " headings, short paragraphs (2-4 sentences), and a closing section on what happens next or why it matters. Use a bulleted list where it genuinely helps (e.g. key details).
- Length: 650-1000 words for news, 800-1200 for features. Reach the length with real substance from the facts and context (background, details, what it means for readers), never with filler or speculation.
- No speculation: do not guess motives, outcomes or "it appears/likely" claims that the facts do not support.
- Attribute reporting naturally ("according to ${input.sourceName}", "X told Y"). Label rumours and leaks clearly.
- No clickbait, no hype without facts, no emojis, no first person "I".
- Never mention AI, models, the newsroom team, "verified facts", or how the article was written.
- Do NOT add a sources section; it is added automatically.`,
    ),
    prompt: `Today's brief: ${input.brief}\n\nSource headline: ${input.headline}\nOur angle: ${input.angle}\nType: ${input.kind}\n\nVerified facts:\n- ${input.facts.join("\n- ")}\n\nContext from the source: ${input.context || "(none)"}${rev}\n\nReturn JSON: {"title":"<headline, max 14 words, specific, no clickbait>","dek":"<one-sentence summary under the headline, max 30 words>","body_md":"<the article in Markdown, without the title>","category":"<one of: ${site.categories.join(", ")}>","tags":["<3-6 short topic tags>"]}${extra}`,
    temperature: 0.75,
    timeoutMs: 120_000,
  });
  const parse = (res: any): Draft => {
  const v = Array.isArray(res) ? res[0] : res?.article ?? res;
  return {
    title: String(v?.title ?? "").trim(),
    dek: String(v?.dek ?? "").trim(),
    body_md: String(v?.body_md ?? v?.body ?? "").trim(),
    category: site.categories.includes(v?.category) ? v.category : site.categories[0],
    tags: Array.isArray(v?.tags) ? v.tags.map((t: any) => String(t).replace(/^#/, "").trim()).filter(Boolean).slice(0, 6) : [],
  };
  };
  const count = (d: Draft) => d.body_md.split(/\s+/).filter(Boolean).length;
  let draft = parse(await ask());
  if (draft.title && count(draft) < 550) {
    // Too short: ask once more to expand with more of the facts and context.
    const longer = parse(
      await ask(`\n\nIMPORTANT: Your first draft was only ${count(draft)} words. Write 700-950 words: add a "Key details" section with a bulleted list of the specifics, explain the background from the context, and add a section on what it means for readers. Use only the facts given.`),
    );
    if (count(longer) > count(draft)) draft = longer;
  }
  const words = count(draft);
  if (!draft.title || words < 400) throw new Error(`Writer returned a too-short article (${words} words); retrying`);
  return draft;
}

// ---------- Editor ----------
export interface Review {
  score: number;
  approve: boolean;
  issues: string[];
  feedback: string;
  /** Copy-edited body, present when approved. */
  body_md?: string;
  title?: string;
  dek?: string;
}

export async function edit(site: Site, facts: string[], context: string, draft: Draft, minScore = 7): Promise<Review> {
  const res = await generateJson<any>({
    system: persona(
      site,
      "editor",
      `Your job: review and proofread the writer's article before it is published. Be strict but fair. Check:
(1) every claim is supported by the verified facts/context (no invented details, numbers or quotes);
(2) the title is accurate, specific and not clickbait;
(3) clear structure with "## " headings and short paragraphs;
(4) correct, natural English: no typos, grammar errors, repeated words or broken sentences;
(5) rumours are labelled, reporting is attributed, tone is neutral and respectful;
(6) no mention of AI, the team, "verified facts" or how it was written; no sources section (added automatically);
(7) no speculation or filler sentences; length at least 550 words.
Score 1-10. Approve only if score >= ${minScore} and there are no factual problems.
If you approve, also return the final copy-edited version: fix any small typos, grammar or flow problems yourself, without changing facts or meaning and without shortening it.
If you do not approve, list each problem with the exact fix.`,
    ),
    prompt: `Verified facts:\n- ${facts.join("\n- ")}\n\nContext: ${context || "(none)"}\n\nArticle to review:\nTITLE: ${draft.title}\nDEK: ${draft.dek}\nBODY:\n${draft.body_md}\n\nReturn JSON: {"score":<1-10>,"approve":true|false,"issues":["<problem + exact fix>"],"feedback":"<summary for the writer, empty if approved>","title":"<final title if approved>","dek":"<final dek if approved>","body_md":"<final copy-edited body in Markdown if approved, otherwise empty>"}`,
    temperature: 0.2,
    timeoutMs: 120_000,
  });
  const v = Array.isArray(res) ? res[0] : res?.review ?? res;
  const score = Math.max(1, Math.min(10, Number(v?.score) || 1));
  const issues = Array.isArray(v?.issues) ? v.issues.map(String).filter(Boolean) : [];
  const body = String(v?.body_md ?? "").trim();
  const approve = Boolean(v?.approve) && score >= minScore;
  return {
    score,
    approve,
    issues,
    feedback: String(v?.feedback ?? "") || issues.join("\n"),
    // Only accept the edited body if it kept the article's length (guards against truncated output).
    body_md: approve && body.length > draft.body_md.length * 0.8 ? body : undefined,
    title: approve && v?.title ? String(v.title).trim() : undefined,
    dek: approve && v?.dek ? String(v.dek).trim() : undefined,
  };
}

// ---------- Publisher ----------
export interface PublishMeta {
  seo_title: string;
  slug: string;
  meta_description: string;
  tags: string[];
  category: string;
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

export async function prepareForPublishing(site: Site, title: string, dek: string, body: string, draftTags: string[], draftCategory: string): Promise<PublishMeta> {
  const res = await generateJson<any>({
    system: persona(
      site,
      "publisher",
      "Your job: prepare the approved article for publishing on the web: a search-friendly headline (keep it accurate, keep the key name/subject early, max 70 characters), a short URL slug, a meta description (140-160 characters, plain and inviting), 3-6 tags (Title Case, specific: names of games/shows/films/dishes, platforms, studios) and the category.",
    ),
    prompt: `Headline: ${title}\nDek: ${dek}\nCategories: ${site.categories.join(", ")}\nWriter's tags: ${draftTags.join(", ")}\n\nArticle start:\n${body.slice(0, 2500)}\n\nReturn JSON: {"seo_title":"...","slug":"lowercase-words-with-hyphens","meta_description":"...","tags":["..."],"category":"<one of the categories>"}`,
    temperature: 0.3,
  });
  const v = Array.isArray(res) ? res[0] : res;
  const seo = String(v?.seo_title ?? "").trim();
  return {
    seo_title: seo && seo.length <= 90 ? seo : title,
    slug: slugify(String(v?.slug ?? "")) || slugify(title),
    meta_description: String(v?.meta_description ?? dek).trim().slice(0, 170),
    tags: (Array.isArray(v?.tags) ? v.tags : draftTags).map((t: any) => String(t).replace(/^#/, "").trim()).filter(Boolean).slice(0, 6),
    category: site.categories.includes(v?.category) ? v.category : draftCategory,
  };
}
