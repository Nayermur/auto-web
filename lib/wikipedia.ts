import type { FeedItem } from "./sources";

/** Evergreen food topics the Food room can write features about. */
export const FOOD_TOPICS = [
  "Biryani", "Ramen", "Pho", "Paella", "Croissant", "Kimchi", "Sushi", "Tacos", "Pizza Margherita", "Bánh mì",
  "Jollof rice", "Pad thai", "Dim sum", "Baklava", "Hummus", "Falafel", "Tiramisu", "Ceviche", "Pierogi", "Goulash",
  "Shakshouka", "Dumpling", "Khachapuri", "Laksa", "Rendang", "Bibimbap", "Tagine", "Moussaka", "Poutine", "Gumbo",
  "Jambalaya", "Fish and chips", "Haggis", "Borscht", "Ratatouille", "Bouillabaisse", "Crème brûlée", "Macaron", "Churro", "Empanada",
  "Arepa", "Feijoada", "Mole (sauce)", "Tamale", "Gyro (food)", "Shawarma", "Kebab", "Doner kebab", "Samosa", "Dosa",
  "Idli", "Naan", "Chapati", "Butter chicken", "Tandoori chicken", "Rogan josh", "Haleem", "Nihari", "Pani puri", "Jalebi",
  "Gulab jamun", "Rasgulla", "Hilsa", "Pitha", "Khichdi", "Mochi", "Tempura", "Okonomiyaki", "Takoyaki", "Onigiri",
  "Udon", "Soba", "Miso soup", "Tteokbokki", "Bulgogi", "Peking duck", "Mapo tofu", "Xiaolongbao", "Hot pot", "Congee",
  "Satay", "Nasi goreng", "Adobo", "Lumpia", "Tom yum", "Green curry", "Som tam", "Mango sticky rice", "Halo-halo", "Lechon",
  "Couscous", "Injera", "Bobotie", "Bunny chow", "Suya", "Fufu", "Ful medames", "Koshari", "Mansaf", "Kibbeh",
  "Tabbouleh", "Fattoush", "Börek", "Simit", "Turkish delight", "Lahmacun", "Baba ghanoush", "Gazpacho", "Tortilla de patatas", "Risotto",
  "Carbonara", "Lasagne", "Gelato", "Focaccia", "Pesto", "Osso buco", "Cannoli", "Fondue", "Raclette", "Sauerkraut",
  "Bratwurst", "Pretzel", "Strudel", "Schnitzel", "Smørrebrød", "Gravlax", "Cinnamon roll", "Pavlova", "Lamington", "Meat pie",
  "Bagel", "Cheesecake", "Pancake", "Waffle", "Brownie", "Barbecue", "Clam chowder", "Hamburger", "Hot dog", "Apple pie",
  "Sourdough", "Chocolate", "Vanilla", "Saffron", "Cardamom", "Black pepper", "Cinnamon", "Turmeric", "Chili pepper", "Coffee",
  "Tea", "Matcha", "Masala chai", "Kombucha", "Miso", "Soy sauce", "Fish sauce", "Olive oil", "Parmigiano Reggiano", "Mozzarella",
  "Brie", "Roquefort", "Basmati", "Jasmine rice", "Quinoa", "Tofu", "Tempeh", "Avocado", "Mango", "Durian",
  "Jackfruit", "Lychee", "Pomegranate", "Fermentation in food processing", "Maillard reaction", "Sous vide", "Smoking (cooking)", "Pickling", "Umami", "Street food",
];

const UA = "Mozilla/5.0 (compatible; content-research/1.0)";

/** A handful of random, not-yet-used topics with their Wikipedia summaries. */
export async function wikipediaItems(topics: string[], used: Set<string>, n = 8): Promise<FeedItem[]> {
  const pool = topics.filter((t) => !used.has(wikiUrl(t)));
  const picks: string[] = [];
  while (picks.length < n && pool.length) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  const items = await Promise.all(
    picks.map(async (t) => {
      try {
        const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`, {
          headers: { "User-Agent": UA },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return null;
        const j: any = await res.json();
        return { title: j.title ?? t, link: wikiUrl(t), summary: String(j.extract ?? "").slice(0, 700), feed: "Wikipedia" } as FeedItem;
      } catch {
        return null;
      }
    }),
  );
  return items.filter((i): i is FeedItem => !!i && i.summary.length > 80);
}

export function wikiUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
}

export function isWikipedia(url: string): boolean {
  return /^https:\/\/en\.wikipedia\.org\/wiki\//.test(url);
}

/** Plain-text article body from Wikipedia. */
export async function wikipediaText(url: string): Promise<string> {
  const title = decodeURIComponent(url.split("/wiki/")[1] ?? "");
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) return "";
    const j: any = await res.json();
    const page: any = Object.values(j?.query?.pages ?? {})[0];
    return String(page?.extract ?? "").replace(/\n{2,}/g, "\n").slice(0, 14_000);
  } catch {
    return "";
  }
}
