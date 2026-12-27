import { run } from "./env";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { required, closeDb } from "../lib/db";
import { issueEvaluationToken, authenticateBearer } from "../lib/identity";
import { evalProfile } from "../lib/profile";
import { search } from "../lib/menu";
import { hostGroup, guestGroup } from "../lib/groups";
import { edit, view } from "../lib/cart";
import { place, preview, order, revokePreview } from "../lib/orders";

async function user(overrides: Record<string, unknown> = {}) {
  const token = await issueEvaluationToken(
    evalProfile.parse({
      diet: "veg",
      city: "Bengaluru",
      allergens: ["peanut"],
      budget: 500,
      ...overrides,
    }),
    "commerce-test",
  );
  const owner = await authenticateBearer("Bearer " + token);
  assert(owner);
  return owner;
}

run(async () => {
  for (const key of ["DATABASE_URL", "MIGRATION_DATABASE_URL"]) {
    assert(
      ["127.0.0.1", "localhost"].includes(new URL(required(key)).hostname),
      "Local fixtures only",
    );
  }
  const admin = postgres(required("MIGRATION_DATABASE_URL"), { max: 1 });
  try {
    const a = await user(),
      b = await user();
    const choices = await search(a, {
      min_spice: 4,
      max_price: 299,
      max_eta_minutes: 30,
    });
    const match = choices.restaurants
      .find((r) => r.id === "R085")
      ?.dishes.find((i) => i.id === "D2114");
    assert.equal(match?.eta_minutes, 19);
    for (const [dish_id, code] of [
      ["D0002", "DIET"],
      ["D0010", "ALLERGEN"],
      ["D0301", "CLOSED"],
      ["D9999", "NOT_FOUND"],
    ]) {
      await assert.rejects(edit(a, { dish_id }), { code });
    }
    const input = { dish_id: "D0001", operation_id: randomUUID() };
    const [first, retry] = await Promise.all([edit(a, input), edit(a, input)]);
    assert.deepEqual(first, retry);
    assert.equal(first.total, 343);
    await assert.rejects(edit(a, { ...input, quantity: 2 }), {
      code: "CONFLICT",
    });
    await assert.rejects(edit(a, { dish_id: "D0001" }), { code: "BUDGET" });
    await assert.rejects(edit(a, { dish_id: "D2114" }), { code: "MIXED" });
    await assert.rejects(
      edit(a, {
        operation: "swap",
        previous_dish_id: "D0001",
        dish_id: "D0002",
      }),
      { code: "DIET" },
    );
    assert.deepEqual(await view(a), first);
    assert.equal((await view(b)).total, 0);
    const invite = await hostGroup(a, "start");
    assert(invite.key);
    assert.equal((await hostGroup(b, "status")).active, false);
    for (const [dish, code] of [
      ["D0002", "DIET"],
      ["D0010", "ALLERGEN"],
      ["D0001", "BUDGET"],
      ["D2114", "MIXED"],
    ]) {
      await assert.rejects(
        guestGroup(invite.key, { dish, revision: first.revision }),
        { code },
      );
    }
    assert.deepEqual(await view(a), first);
    const rotated = await hostGroup(a, "start");
    assert(rotated.key);
    await assert.rejects(guestGroup(invite.key), { code: "LINK" });
    await admin`update twiggy.group_links set expires_at=now()-interval '1 second' where owner_id=${a}`;
    await assert.rejects(guestGroup(rotated.key), { code: "LINK" });
    const shared = await user({ budget: 1000 });
    const initial = await edit(shared, { dish_id: "D0001" });
    const link = await hostGroup(shared, "start");
    assert(link.key);
    const beforeAdd = await preview(shared, {});
    await guestGroup(link.key, { dish: "D0001", revision: initial.revision });
    await assert.rejects(place(shared, beforeAdd), {
      code: "INVALID_CONFIRMATION",
    });
    await place(shared, await preview(shared, {}));
    await assert.rejects(guestGroup(link.key), { code: "LINK" });
    console.log(
      "Group limits, rotation, expiry, stale preview and checkout revocation passed.",
    );
    const old = await preview(a, {});
    await edit(a, {
      dish_id: "D2114",
      operation: "swap",
      previous_dish_id: "D0001",
      constraints: { max_price: 299 },
    });
    await assert.rejects(place(a, old), { code: "INVALID_CONFIRMATION" });
    await assert.rejects(
      edit(a, {
        dish_id: "D0001",
        operation: "swap",
        previous_dish_id: "D2114",
      }),
      { code: "BUDGET" },
    );
    const revoked = await preview(a, {});
    await revokePreview(a, revoked.confirmation_id);
    await assert.rejects(place(a, revoked), { code: "INVALID_CONFIRMATION" });
    const expired = await preview(a, {});
    await admin`update twiggy.carts set expires_at=now()-interval '1 second' where owner_id=${a}`;
    await assert.rejects(place(a, expired), { code: "EXPIRED" });
    const changed = await preview(a, {});
    await admin`update twiggy.profiles set revision=revision+1 where owner_id=${a}`;
    await assert.rejects(place(a, changed), { code: "STALE" });
    const p = await preview(a, {});
    await assert.rejects(place(b, p), { code: "INVALID_CONFIRMATION" });
    const race = await Promise.allSettled([place(a, p), place(a, p)]);
    assert.equal(race.filter((x) => x.status === "fulfilled").length, 1);
    const success = race.find((x) => x.status === "fulfilled");
    assert(success);
    const placed = success.value;
    await assert.rejects(place(a, p), {
      code: "CONSUMED",
      order_id: placed.order_id,
    });
    assert.equal((await view(a)).total, 0);
    await assert.rejects(order(b, placed, true), { code: "NOT_FOUND" });
    assert.equal((await order(a, placed, true)).status, "CANCELLED");
    assert.equal((await order(a, placed)).status, "CANCELLED");
    console.log(
      "Passed search, safety, edit replay, rollback, revocation, expiry, ownership, race and cancellation.",
    );
    const c = await user({ city: "Pune", budget: 3000 });
    await edit(c, { dish_id: "D0559", quantity: 20 });
    assert.equal((await preview(c, {})).next_action, "CONFIRM_ORDER");
    await edit(c, { dish_id: "D0559" });
    const review = await preview(c, {});
    assert.equal(review.next_action, "ACKNOWLEDGE_AMOUNT");
    await assert.rejects(place(c, review), { code: "AMOUNT" });
    await assert.rejects(
      preview(c, {
        review_id: review.confirmation_id,
        acknowledged_total: 2000,
      }),
      { code: "AMOUNT" },
    );
    const final = await preview(c, {
      review_id: review.confirmation_id,
      acknowledged_total: 2100,
    });
    assert.notEqual(final.confirmation_id, review.confirmation_id);
    await assert.rejects(place(c, review), { code: "INVALID_CONFIRMATION" });
    const high = await place(c, final);
    for (const [age, status] of [
      [16, "ACCEPTED"],
      [31, "PREPARING"],
      [61, "OUT_FOR_DELIVERY"],
      [91, "DELIVERED"],
    ] as const) {
      await admin`update twiggy.orders set placed_at=now()-${age}::int*interval '1 second' where id=${high.order_id}`;
      assert.equal((await order(c, high, age >= 31)).status, status);
    }
    console.log(
      "Passed ₹2,000/₹2,100 consent, simulation and late cancellation.",
    );
  } finally {
    await Promise.all([admin.end(), closeDb()]);
  }
});
