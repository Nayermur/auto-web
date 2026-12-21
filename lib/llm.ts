/**
 * Language model access with fallbacks:
 *  1. Gemini API directly (free tier) when GEMINI_API_KEY is set, trying each model in GEMINI_MODELS.
 *  2. Vercel AI Gateway (OpenAI-compatible) with AI_GATEWAY_API_KEY or the deployment's OIDC token.
 */
import { getVercelOidcToken } from "@vercel/oidc";

export interface GenerateOptions {
  system: string;
  prompt: string;
  json?: boolean;
  temperature?: number;
  timeoutMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Rooms work in parallel inside one function run; keep the number of model calls in flight small
// so per-minute rate limits are respected.
const MAX_CONCURRENT = Number(process.env.LLM_CONCURRENCY || 2);
let inFlight = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  inFlight++;
  try {
    return await fn();
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}

/** Seconds the provider asked us to wait, if it said so. */
function retryAfter(msg: string): number | null {
  const m = msg.match(/retry (?:after|in) ([\d.]+)\s*s/i);
  return m ? Math.ceil(Number(m[1])) : null;
}
let rotation = 0;

class HttpError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function geminiOnce(model: string, key: string, o: GenerateOptions): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: "user", parts: [{ text: o.prompt }] }],
      generationConfig: {
        temperature: o.temperature ?? 0.7,
        ...(o.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 90_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(`Gemini ${model} HTTP ${res.status}: ${body?.error?.message ?? "error"}`, res.status);
  const text = body?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
  if (!text) throw new HttpError(`Gemini ${model} returned no text (${body?.candidates?.[0]?.finishReason})`, 502);
  return text;
}

async function gatewayToken(): Promise<string | null> {
  if (process.env.AI_GATEWAY_API_KEY) return process.env.AI_GATEWAY_API_KEY;
  try {
    return await getVercelOidcToken();
  } catch {
    return process.env.VERCEL_OIDC_TOKEN ?? null;
  }
}

async function gatewayOnce(model: string, token: string, o: GenerateOptions): Promise<string> {
  const res = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model,
      temperature: o.temperature ?? 0.7,
      messages: [
        { role: "system", content: o.system },
        { role: "user", content: o.prompt },
      ],
      ...(o.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(o.timeoutMs ?? 90_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(`Gateway ${model} HTTP ${res.status}: ${body?.error?.message ?? JSON.stringify(body).slice(0, 200)}`, res.status);
  const content = body?.choices?.[0]?.message?.content;
  const text = Array.isArray(content) ? content.map((c: any) => c.text ?? "").join("") : content ?? "";
  if (!text) throw new HttpError(`Gateway ${model} returned no text`, 502);
  return text;
}

export function llmProvider(): string {
  return process.env.GEMINI_API_KEY ? "gemini" : "gateway";
}

export function generate(o: GenerateOptions): Promise<string> {
  return withSlot(() => generateInner(o));
}

async function generateInner(o: GenerateOptions): Promise<string> {
  const errors: string[] = [];
  const key = process.env.GEMINI_API_KEY;
  if (key) {
    const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash,gemini-3-flash,gemini-3.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);
    for (const model of models) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return await geminiOnce(model, key, o);
        } catch (e: any) {
          errors.push(e.message);
          if ((e.status === 429 || e.status === 503) && attempt === 0) {
            await sleep(e.status === 429 ? 15_000 : 5_000);
            continue;
          }
          break;
        }
      }
    }
  }
  const token = await gatewayToken();
  if (token) {
    const list = (process.env.LLM_MODEL || "google/gemini-2.5-flash,google/gemini-3-flash,google/gemini-2.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);
    // Start from a different model each call to spread load across per-model limits.
    const start = rotation++ % list.length;
    const models = [...list.slice(start), ...list.slice(0, start)];
    for (let round = 0; round < 2; round++) {
      let shortestWait = Infinity;
      for (const model of models) {
        try {
          return await gatewayOnce(model, token, o);
        } catch (e: any) {
          errors.push(e.message.slice(0, 160));
          if (e.status === 429) shortestWait = Math.min(shortestWait, retryAfter(e.message) ?? 20);
        }
      }
      if (shortestWait === Infinity || shortestWait > 50) break;
      await sleep((shortestWait + 1) * 1000);
    }
  } else if (!key) {
    errors.push("No language model configured (set GEMINI_API_KEY or AI_GATEWAY_API_KEY)");
  }
  throw new Error(`All language models failed: ${errors.join(" | ")}`);
}

function parseJson<T>(text: string): T {
  let cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = cleaned.search(/[\[{]/);
  if (start > 0) cleaned = cleaned.slice(start);
  return JSON.parse(cleaned) as T;
}

/** Ask for JSON and parse it; asks once more if the model returns broken JSON. */
export async function generateJson<T>(o: Omit<GenerateOptions, "json">): Promise<T> {
  const first = await generate({ ...o, json: true });
  try {
    return parseJson<T>(first);
  } catch {
    const second = await generate({
      ...o,
      json: true,
      prompt: `${o.prompt}\n\nIMPORTANT: Your previous answer was not valid JSON. Return ONLY one valid JSON object.`,
    });
    return parseJson<T>(second);
  }
}

/** Health check: calls Gemini directly (no fallback) and reports which models answer. */
export async function checkGemini(): Promise<{ configured: boolean; results: { model: string; ok: boolean; detail: string }[] }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { configured: false, results: [] };
  const models = (process.env.GEMINI_MODELS || "gemini-3.5-flash,gemini-3-flash,gemini-3.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);
  const results = [];
  for (const model of models) {
    try {
      const text = await geminiOnce(model, key, { system: "You are a health check.", prompt: "Reply with the single word OK.", timeoutMs: 20_000 });
      results.push({ model, ok: true, detail: text.trim().slice(0, 40) });
    } catch (e: any) {
      results.push({ model, ok: false, detail: String(e?.message ?? e).slice(0, 200) });
    }
  }
  return { configured: true, results };
}
