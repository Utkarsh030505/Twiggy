import { evalProfile } from "../../../../lib/profile";
import { issueEvaluationToken } from "../../../../lib/identity";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Expected application/json" }, { status: 415, headers });
  }
  const body = await request.text();
  if (body.length > 4096) return new Response(null, { status: 413 });
  let input: unknown;
  try { input = JSON.parse(body); } catch { input = null; }
  const profile = evalProfile.safeParse(input);
  if (!profile.success) return Response.json({ error: "Invalid evaluation profile" }, { status: 400, headers });
  try {
    const source = process.env.VERCEL ? request.headers.get("x-real-ip") ?? "unknown" : "local";
    const token = await issueEvaluationToken(profile.data, source);
    if (!token) return Response.json({ error: "Try again in a minute" }, {
      status: 429, headers: { ...headers, "Retry-After": "60" },
    });
    return Response.json({ token }, { headers });
  } catch {
    return Response.json({ error: "Evaluation service unavailable" }, { status: 503, headers });
  }
}
