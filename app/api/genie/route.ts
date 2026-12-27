import { authClient, json, sameOrigin } from "../../../lib/auth";
import { authenticateBearer } from "../../../lib/identity";
import { connect } from "../../../lib/genie/tools";
import { feedback, conversation, loadSession } from "../../../lib/genie/graph";
export const runtime = "nodejs";
export const maxDuration = 120;

async function handler(request: Request) {
  const auth = request.headers.get("authorization");
  if (!auth && request.method === "POST" && !sameOrigin(request))
    return json({ error: "Invalid origin" }, 403);
  const owner = auth
    ? await authenticateBearer(auth)
    : (await (await authClient()).getUser()).data.user?.id;
  const session = owner && (await loadSession(owner, request.method === "GET"));
  if (!owner || !session)
    return json({ error: "Set up your profile first." }, 401);
  const raw = request.method === "POST" ? await request.text() : null;
  const parsed =
    raw !== null
      ? feedback.safeParse(
          raw.length < 4096
            ? (() => {
                try {
                  return JSON.parse(raw);
                } catch {
                  return null;
                }
              })()
            : null,
        )
      : null;
  if (parsed && !parsed.success)
    return json({ error: "Invalid feedback." }, 400);
  const input = parsed?.data;
  if (
    input &&
    /https?:|@|\b(?:address|password|api key|deliver to)\b|\d{8,}/i.test(
      input.text,
    )
  )
    return json(
      { error: "Keep contact and delivery details in your profile." },
      400,
    );
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: Record<string, unknown>) => {
        if (!closed)
          try {
            controller.enqueue(
              new TextEncoder().encode(JSON.stringify(event) + "\n"),
            );
          } catch {
            closed = true;
          }
      };
      let client;
      try {
        client = await connect(owner, send);
        if (input) {
          await conversation(owner, input, client.call, send, session);
        } else {
          // Checkpoints and cart snapshots use separate pools. Neither read depends on the other.
          const [cart] = await Promise.all([
            client.call("view_cart"),
            conversation(owner, undefined, client.call, send, session),
          ]);
          send({ cart });
        }
      } catch (e) {
        send({
          error:
            e instanceof Error && e.message === "STALE"
              ? "This chat changed. Reopen Genie to continue."
              : "Genie is unavailable. Reopen the chat to check your cart.",
        });
      } finally {
        await client?.close().catch(() => {});
        if (!closed)
          try {
            controller.close();
          } catch {}
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
export { handler as GET, handler as POST };
