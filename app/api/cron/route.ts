import { runAll } from "@/lib/pipeline";
import { checkGemini } from "@/lib/llm";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const url = new URL(req.url);
  if (!secret || (auth !== `Bearer ${secret}` && url.searchParams.get("key") !== secret)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (url.searchParams.get("check") === "llm") return Response.json(await checkGemini());
  const results = await runAll();
  return Response.json({ ok: true, results });
}
