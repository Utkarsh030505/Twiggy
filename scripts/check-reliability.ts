import { run } from "./env";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { asOwner, closeDb, required } from "../lib/db";
import { issueEvaluationToken, authenticateBearer } from "../lib/identity";
import { view, edit } from "../lib/cart";
import { orderHistory } from "../lib/orders";
import { conversation, feedback } from "../lib/genie/graph";
import { connect, type Call } from "../lib/genie/tools";
import { z } from "zod";

const request = z.object({
  conversation: z.uuid(),
  version: z.int(),
  interrupt: z.string().nullable(),
  lastOrder: z.string().optional(),
  messages: z.array(z.object({ text: z.string() })),
});
type Input = z.infer<typeof feedback>;
const profile = {
  city: "Bengaluru",
  diet: "veg",
  budget: 500,
  allergens: [],
} as const;
async function user() {
  const token = await issueEvaluationToken(
    { ...profile, allergens: [] },
    "release",
  );
  const id = await authenticateBearer("Bearer " + token);
  assert(id);
  return id;
}
async function observe(owner: string, input?: Input, failAfter?: string) {
  let state: unknown;
  const send = (event: Record<string, unknown>) => {
    if (event.state) state = event.state;
  };
  const client = await connect(owner, send);
  const call: Call = async (name, args) => {
    const value = await client.call(name, args);
    // Terminate this isolated worker after commit and before the graph checkpoints.
    if (name === failAfter) process.exit(77);
    return value;
  };
  try {
    await conversation(owner, input, call, send);
    const { lastOrder, messages, ...session } = request.parse(state);
    return { session, lastOrder, messages };
  } finally {
    await client.close();
  }
}
async function step(owner: string, input?: Input, failAfter?: string) {
  return (await observe(owner, input, failAfter)).session;
}
async function prepare(id: string) {
  const initial = await step(id);
  const edited = await step(id, {
    ...initial,
    reply: randomUUID(),
    text: "Add",
    edit: { dish_id: "D0001" },
  });
  const preview = await step(id, {
    ...edited,
    reply: randomUUID(),
    text: "Checkout",
  });
  assert(preview.interrupt);
  return { ...preview, reply: randomUUID(), text: "yes" };
}
run(async () => {
  if (new URL(required("DATABASE_URL")).hostname !== "127.0.0.1")
    throw Error("Local test database required");
  if (process.argv[2] === "worker") {
    const { owner, input, tool } = JSON.parse(process.argv[3]);
    await step(owner, input, tool);
    throw Error("Expected worker exit");
  }
  try {
    for (const tool of ["add_to_cart", "place_order"]) {
      const owner = await user();
      const input =
        tool === "place_order"
          ? await prepare(owner)
          : {
              ...(await step(owner)),
              reply: randomUUID(),
              text: "Add",
              edit: { dish_id: "D0001" },
            };
      const child = spawnSync(
        process.execPath,
        [
          "--import",
          "tsx",
          process.argv[1],
          "worker",
          JSON.stringify({ owner, input, tool }),
        ],
        { windowsHide: true, timeout: 30000 },
      );
      assert.equal(child.status, 77);
      // Advance the lease only on this test user's session rather than sleeping 150s.
      await asOwner(owner, async (tx) => {
        await tx`update twiggy.sessions set busy_until=now()-interval '1 second' where owner_id=${owner}`;
      });
      const recovery = await observe(owner);
      const restored = recovery.session;
      assert(!restored.interrupt);
      await assert.rejects(step(owner, input), /STALE/);
      const history = await orderHistory(owner, 1);
      if (tool === "place_order") {
        assert.equal(history.orders.length, 1);
        assert.equal((await view(owner)).total, 0);
        assert.equal(recovery.lastOrder, history.orders[0].id);
        const tracked = await observe(owner, {
          ...restored,
          reply: randomUUID(),
          text: "Track",
        });
        assert.equal(tracked.session.version, restored.version + 1);
        assert.match(tracked.messages.at(-1)?.text ?? "", /^Your order is /);
      } else {
        assert.equal((await view(owner)).total, 343);
        const again = await edit(owner, {
          dish_id: "D0001",
          operation_id: input.reply,
        });
        assert.equal(again.total, 343);
      }
      console.log(tool, "worker loss and stale reply passed");
    }
    const id = await user(),
      yes = await prepare(id);
    const other = await user();
    await assert.rejects(step(other, yes), /STALE/);
    const race = await Promise.allSettled([
      step(id, yes),
      step(id, { ...yes, reply: randomUUID(), text: "no" }),
    ]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
    const accepted = race[0].status === "fulfilled";
    assert.equal((await orderHistory(id, 1)).orders.length, accepted ? 1 : 0);
    assert.equal((await view(id)).total, accepted ? 0 : 343);
    console.log("Approve vs reject serialized, wrong owner denied.");
    const ids = await Promise.all(Array.from({ length: 10 }, user));
    const times: number[] = [];
    await Promise.all(
      ids.map(async (owner, i) => {
        await edit(owner, { dish_id: "D0001" });
        for (let j = 0; j < 5; j++) {
          const start = performance.now();
          const result = await view(owner);
          times.push(performance.now() - start);
          assert.equal(result.total, 343);
        }
        await asOwner(owner, async (tx) => {
          const rows = await tx`select owner_id from twiggy.cart_lines`;
          assert.equal(rows.length, 1);
          assert.equal(rows[0].owner_id, ids[i]);
        });
      }),
    );
    console.log(
      "10 independent carts, 50 warm concurrent view_cart service reads, p95 ms",
      Math.ceil(times.sort((a, b) => a - b)[47]),
    );
  } finally {
    await closeDb();
  }
  process.exit(0);
});
