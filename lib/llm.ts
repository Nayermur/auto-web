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

export async function generate(o: GenerateOptions): Promise<string> {
  const errors: string[] = [];
  const key = process.env.GEMINI_API_KEY;
  if (key) {
    const models = (process.env.GEMINI_MODELS || "gemini-2.5-flash,gemini-2.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);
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
    const models = (process.env.LLM_MODEL || "google/gemini-2.5-flash,google/gemini-2.5-flash-lite").split(",").map((m) => m.trim()).filter(Boolean);
    for (const model of models) {
      try {
        return await gatewayOnce(model, token, o);
      } catch (e: any) {
        errors.push(e.message);
      }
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
