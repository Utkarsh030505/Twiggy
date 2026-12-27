// Loopback only. Measure real Genie turns without using the Gemini quota.
import "./env";
import assert from "node:assert/strict";
import { createServer, createConnection, type Socket } from "node:net";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { issueEvaluationToken } from "../lib/identity";
import { required, closeDb } from "../lib/db";
import { GET, POST } from "../app/api/genie/route";

async function main() {
  const url = new URL(required("DATABASE_URL"));
  assert.equal(url.hostname, "127.0.0.1", "Local test database required");
  process.env.TWIGGY_FIXTURES = "1";
  process.env.GEMINI_API_KEY = "";
  const delay = Number(process.argv[2] ?? 20);
  assert([0, 20, 50].includes(delay));
  const port = Number(url.port || 5432);
  let chunks = 0;
  const sockets = new Set<Socket>();
  // Hold each inbound database chunk briefly. No parsing, recording or forwarding outside loopback.
  const server = createServer((client) => {
    const pg = createConnection(port, "127.0.0.1");
    for (const s of [client, pg]) {
      sockets.add(s);
      s.setNoDelay(true);
      s.on("error", () => s.destroy());
      s.on("close", () => {
        sockets.delete(s);
        (s === pg ? client : pg).destroy();
      });
    }
    client.pipe(pg);
    pg.on("data", (chunk) => {
      chunks++;
      if (delay)
        setTimeout(() => {
          if (!client.destroyed) client.write(chunk);
        }, delay);
      else client.write(chunk);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  url.port = String(address.port);
  process.env.DATABASE_URL = url.href;
  try {
    for (let run = 0; run <= 3; run++) {
      const token = await issueEvaluationToken(
        { city: "Bengaluru", budget: 500, allergens: ["peanut"], diet: "veg" },
        "latency",
      );
      assert(token);
      let state:
        | {
            conversation: string;
            version: number;
            interrupt: string | null;
            decision?: { reason: string };
          }
        | undefined;
      async function turn(name: string, text?: string) {
        const start = performance.now();
        chunks = 0;
        const res = await (text ? POST : GET)(
          new Request("http://127.0.0.1/api/genie", {
            method: text ? "POST" : "GET",
            headers: {
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            },
            body: text
              ? JSON.stringify({
                  text,
                  reply: randomUUID(),
                  conversation: state?.conversation,
                  interrupt: state?.interrupt,
                  version: state?.version,
                })
              : undefined,
          }),
        );
        assert.equal(res.status, 200);
        const events = (await res.text())
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line));
        assert(!events.some((e) => e.error || e.modelRequest));
        state = events.find((e) => e.state)?.state;
        assert(state);
        const tools = events.filter((e) => e.tool).map((e) => e.tool);
        if (name === "preview")
          assert.deepEqual(tools, [
            "view_cart",
            "search_restaurants",
            "get_menu",
            "add_to_cart",
            "preview_order",
          ]);
        if (name === "approve")
          assert.deepEqual(tools, ["place_order", "view_cart"]);
        console.log(
          run,
          name,
          Math.round(performance.now() - start),
          "ms",
          chunks,
          "DB chunks",
          tools.join(","),
        );
        return events;
      }
      await turn("open");
      const preview = await turn(
        "preview",
        "Order something spicy under ₹300 in 30 minutes, no peanuts",
      );
      assert.equal(state?.decision?.reason, "approve");
      assert(
        preview.some((e) => e.cart?.total === 272) &&
          !preview.some((e) => e.order),
      );
      const pending = state?.interrupt;
      assert(pending);
      await turn("reload");
      assert.equal(state?.interrupt, pending);
      const placement = await turn("approve", "yes");
      assert(
        placement.some((e) => e.order?.total === 272) &&
          placement.some((e) => e.cart?.total === 0),
      );
    }
  } finally {
    await closeDb();
    server.close();
    // Allow the LangGraph pool to retire idle connections before the proxy exits.
    for (const s of sockets) s.unref();
  }
}
main().catch((e) => {
  console.error(
    "Latency check failed",
    e.name,
    e.code,
    e.stack?.split("\n").find((s: string) => s.includes("check-latency.ts")),
  );
  process.exitCode = 1;
});
