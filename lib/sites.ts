/**
 * The company: four rooms, one website each. Everything about a site lives here:
 * brand, domains, look, sources, voice and the five workers in its room.
 *
 * Moving a site to its own domain later: put the new domain first in `domains`
 * (it becomes the primary one) and keep the old subdomain in the list; requests to
 * any non-primary domain are redirected to the primary domain.
 */

export type AgentRole = "scout" | "researcher" | "writer" | "editor" | "publisher";
export const ROLES: AgentRole[] = ["scout", "researcher", "writer", "editor", "publisher"];

export interface Worker {
  name: string;
  role: AgentRole;
  title: string;
}

export interface Source {
  name: string;
  url: string;
  /** Optional regex: keep only items whose title/summary match. */
  filter?: string;
}

export interface Site {
  id: string;
  room: string;
  name: string;
  tagline: string;
  description: string;
  /** First entry is the primary domain. */
  domains: string[];
  topic: string;
  audience: string;
  voice: string;
  categories: string[];
  postsPerDay: number;
  /** Hour offset (UTC) of the first publishing slot; staggers rooms through the day. */
  firstSlotUtc: number;
  enabled: boolean;
  theme: {
    bg: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    accent2: string;
    headingFont: string;
    bodyFont: string;
    dark: boolean;
  };
  /** Colours for the pixel office room. */
  office: { wallLeft: string; wallRight: string; floorA: string; floorB: string; rug: string };
  sources: Source[];
  workers: Worker[];
}

export const COORDINATOR = { name: "Nadia", title: "Coordinator" };

export const SITES: Site[] = [
  {
    id: "game",
    room: "Game Room",
    name: "NullNest",
    tagline: "Games, updates and everything in between",
    description:
      "NullNest covers video game news, release dates, patches, trailers and industry updates for PC, PlayStation, Xbox, Switch and mobile players.",
    domains: ["nullnest.com", "www.nullnest.com"],
    topic: "video games: news, updates, releases, patches, trailers, studios and the games industry",
    audience: "everyday gamers who want clear, quick and accurate game news",
    voice: "Energetic and clear, like a friend who follows every launch. No hype words without facts behind them.",
    categories: ["News", "Updates", "Releases", "Industry", "Guides"],
    postsPerDay: 2,
    firstSlotUtc: 3,
    enabled: true,
    theme: {
      bg: "#0b0f17",
      surface: "#131a26",
      text: "#e8edf5",
      muted: "#93a1b8",
      accent: "#39ff88",
      accent2: "#7c5cff",
      headingFont: "'Space Grotesk', system-ui, sans-serif",
      bodyFont: "Inter, system-ui, sans-serif",
      dark: true,
    },
    office: { wallLeft: "#2b3a67", wallRight: "#3a2b67", floorA: "#4b5563", floorB: "#434b57", rug: "#1f9d55" },
    sources: [
      { name: "GameSpot", url: "https://www.gamespot.com/feeds/game-news/" },
      { name: "PC Gamer", url: "https://www.pcgamer.com/rss/" },
      { name: "Eurogamer", url: "https://www.eurogamer.net/feed" },
      { name: "Polygon", url: "https://www.polygon.com/rss/index.xml" },
      { name: "Rock Paper Shotgun", url: "https://www.rockpapershotgun.com/feed" },
      { name: "VG247", url: "https://www.vg247.com/feed" },
      { name: "Nintendo Life", url: "https://www.nintendolife.com/feeds/latest" },
      { name: "Push Square", url: "https://www.pushsquare.com/feeds/latest" },
    ],
    workers: [
      { name: "Kai", role: "scout", title: "Scout" },
      { name: "Rin", role: "researcher", title: "Researcher" },
      { name: "Dex", role: "writer", title: "Writer" },
      { name: "Vera", role: "editor", title: "Editor" },
      { name: "Max", role: "publisher", title: "Publisher" },
    ],
  },
  {
    id: "anime",
    room: "Anime Room",
    name: "Machmari",
    tagline: "Anime news, seasons and stories",
    description:
      "Machmari follows anime and manga: new seasons, announcements, trailers, streaming, studios and the stories fans are talking about.",
    domains: ["machmari.site", "www.machmari.site"],
    topic: "anime and manga: announcements, new seasons, trailers, release dates, streaming, studios, films",
    audience: "anime fans, from casual watchers to seasonal-chart followers",
    voice: "Warm, fan-friendly and precise. Explain context for newcomers without talking down to long-time fans.",
    categories: ["News", "Seasons", "Trailers", "Manga", "Films"],
    postsPerDay: 2,
    firstSlotUtc: 4,
    enabled: true,
    theme: {
      bg: "#fff7f9",
      surface: "#ffffff",
      text: "#24151c",
      muted: "#7b6470",
      accent: "#e8457a",
      accent2: "#6a4cff",
      headingFont: "'Zen Maru Gothic', 'Nunito', system-ui, sans-serif",
      bodyFont: "Nunito, system-ui, sans-serif",
      dark: false,
    },
    office: { wallLeft: "#d9577f", wallRight: "#f2a6be", floorA: "#e7d3c1", floorB: "#dcc6b2", rug: "#7b5ea7" },
    sources: [
      { name: "Anime News Network", url: "https://www.animenewsnetwork.com/all/rss.xml?ann-edition=w" },
      { name: "Crunchyroll News", url: "https://cr-news-api-service.prd.crunchyrollsvc.com/v1/en-US/rss" },
      { name: "MyAnimeList", url: "https://myanimelist.net/rss/news.xml" },
      { name: "Anime Corner", url: "https://animecorner.me/feed/" },
      { name: "Otaku USA", url: "https://otakuusamagazine.com/feed/" },
    ],
    workers: [
      { name: "Haru", role: "scout", title: "Scout" },
      { name: "Yumi", role: "researcher", title: "Researcher" },
      { name: "Sora", role: "writer", title: "Writer" },
      { name: "Aiko", role: "editor", title: "Editor" },
      { name: "Ren", role: "publisher", title: "Publisher" },
    ],
  },
  {
    id: "cinema",
    room: "Cinema Room",
    name: "Reelhouse",
    tagline: "Film news, releases and the stories behind them",
    description:
      "Reelhouse covers movies: casting news, trailers, release dates, box office, festivals and streaming premieres.",
    domains: ["cinema.nullnest.com"],
    topic: "movies and cinema: casting, trailers, release dates, box office, festivals, streaming films, directors",
    audience: "movie lovers who want the news without the gossip",
    voice: "Smart, cinematic and calm. Informative like a good film journalist; no gossip, no sensationalism.",
    categories: ["News", "Trailers", "Box Office", "Streaming", "Festivals"],
    postsPerDay: 2,
    firstSlotUtc: 5,
    enabled: true,
    theme: {
      bg: "#0f0d0b",
      surface: "#1a1714",
      text: "#f3ece2",
      muted: "#a8998a",
      accent: "#e5b25d",
      accent2: "#c2412d",
      headingFont: "'Playfair Display', Georgia, serif",
      bodyFont: "'Source Serif 4', Georgia, serif",
      dark: true,
    },
    office: { wallLeft: "#5a1e1e", wallRight: "#7a2a22", floorA: "#3d2f28", floorB: "#362a24", rug: "#b8862f" },
    sources: [
      { name: "Variety", url: "https://variety.com/v/film/feed/" },
      { name: "The Hollywood Reporter", url: "https://www.hollywoodreporter.com/c/movies/feed/" },
      { name: "Deadline", url: "https://deadline.com/feed/" },
      { name: "IndieWire", url: "https://www.indiewire.com/c/film/feed/" },
      { name: "Collider", url: "https://collider.com/feed/" },
      { name: "/Film", url: "https://www.slashfilm.com/feed/" },
    ],
    workers: [
      { name: "Leo", role: "scout", title: "Scout" },
      { name: "Mara", role: "researcher", title: "Researcher" },
      { name: "Jules", role: "writer", title: "Writer" },
      { name: "Iris", role: "editor", title: "Editor" },
      { name: "Felix", role: "publisher", title: "Publisher" },
    ],
  },
  {
    id: "food",
    room: "Food Room",
    name: "Plateful",
    tagline: "Food stories, trends and kitchen know-how",
    description:
      "Plateful writes about food: dishes and where they come from, food trends, restaurant news, cooking techniques and kitchen tips.",
    domains: ["food.nullnest.com"],
    topic: "food: dishes and their stories, food trends, restaurant and food-industry news, cooking techniques, kitchen tips",
    audience: "curious home cooks and food lovers",
    voice: "Friendly, vivid and practical. Make the reader hungry and a little smarter; precise with facts.",
    categories: ["Stories", "Trends", "News", "Kitchen", "Culture"],
    postsPerDay: 2,
    firstSlotUtc: 6,
    enabled: true,
    theme: {
      bg: "#fbf6ee",
      surface: "#ffffff",
      text: "#2a2118",
      muted: "#7d6d5c",
      accent: "#d9622b",
      accent2: "#4f8a3a",
      headingFont: "'Fraunces', Georgia, serif",
      bodyFont: "'Lora', Georgia, serif",
      dark: false,
    },
    office: { wallLeft: "#4f8a3a", wallRight: "#e07a3f", floorA: "#c9a87c", floorB: "#bf9c70", rug: "#d9622b" },
    sources: [
      { name: "Eater", url: "https://www.eater.com/rss/index.xml" },
      { name: "The Guardian", url: "https://www.theguardian.com/food/rss" },
      { name: "NPR", url: "https://feeds.npr.org/1053/rss.xml" },
      { name: "The Kitchn", url: "https://www.thekitchn.com/main.rss" },
      { name: "Bon Appétit", url: "https://www.bonappetit.com/feed/rss" },
      { name: "Atlas Obscura", url: "https://www.atlasobscura.com/feeds/latest", filter: "food|dish|cook|eat|restaurant|recipe|drink|cuisine|bread|cheese|fruit|spice|chef|tea|coffee|wine|beer|kitchen" },
      { name: "Taste", url: "https://tastecooking.com/feed/" },
      { name: "Wikipedia", url: "wikipedia:food" },
    ],
    workers: [
      { name: "Tara", role: "scout", title: "Scout" },
      { name: "Omar", role: "researcher", title: "Researcher" },
      { name: "Lina", role: "writer", title: "Writer" },
      { name: "Basil", role: "editor", title: "Editor" },
      { name: "Nora", role: "publisher", title: "Publisher" },
    ],
  },
];

export function getSite(id: string): Site | undefined {
  return SITES.find((s) => s.id === id);
}

export function siteForHost(host: string): Site | undefined {
  const h = host.toLowerCase().split(":")[0];
  return SITES.find((s) => s.domains.includes(h));
}

export function primaryUrl(site: Site): string {
  return `https://${site.domains[0]}`;
}

export function worker(site: Site, role: AgentRole): Worker {
  return site.workers.find((w) => w.role === role)!;
}
