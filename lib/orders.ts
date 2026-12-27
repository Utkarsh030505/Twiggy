import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { asOwner, uuidParam, type Tx } from "./db";
import { buildCart, cartOutput, context, persist, validateCart } from "./cart";
import { CommerceError, requireRule } from "./menu";

export const previewInput = z.strictObject({
  review_id: z.uuid().optional(),
  acknowledged_total: z.int().positive().optional(),
});
export const placeInput = z.strictObject({ confirmation_id: z.uuid() });
export const orderInput = z.strictObject({ order_id: z.uuid() });
const snapshot = cartOutput.extend({
  address: z.string(),
  city: z.string(),
  profile_revision: z.int(),
});
export const previewOutput = snapshot.extend({
  confirmation_id: z.uuid(),
  expires_at: z.string(),
  next_action: z.enum(["ACKNOWLEDGE_AMOUNT", "CONFIRM_ORDER"]),
});

async function checkout(tx: Tx, owner: string, id?: string) {
  const c = await context(tx, owner);
  if (id && c.row.preview_id !== id) {
    const [order] =
      await tx`select id from twiggy.orders where confirmation_id=${uuidParam(tx, id)} and owner_id=${uuidParam(tx, owner)}`;
    if (order)
      throw new CommerceError("CONSUMED", "Already ordered.", order.id);
    throw new CommerceError("INVALID_CONFIRMATION", "Request a new preview.");
  }
  const cart = await buildCart(tx, c);
  requireRule(cart.items.length, "EMPTY", "Add a dish first.");
  validateCart(cart);
  const data = {
    ...cart,
    profile_revision: c.profile.revision,
    address: c.profile.address,
    city: c.profile.city,
  };
  if (id) {
    requireRule(
      isDeepStrictEqual(data, c.row.preview.data),
      "STALE",
      "Checkout details changed. Preview again.",
    );
    const [valid] =
      await tx`select 1 from twiggy.carts where owner_id=${uuidParam(tx, owner)} and expires_at>clock_timestamp()`;
    requireRule(valid, "EXPIRED", "Preview expired. Preview again.");
  }
  return { data, review: c.row.preview?.review };
}
export function preview(owner: string, input: z.infer<typeof previewInput>) {
  return asOwner(owner, async (tx) => {
    const { review_id, acknowledged_total } = input;
    const { data, review } = await checkout(tx, owner, review_id);
    if (review_id || acknowledged_total !== undefined) {
      requireRule(
        review_id && review && acknowledged_total === data.total,
        "AMOUNT",
        "Acknowledge the current review ID and exact total.",
      );
    }
    const pending = data.requires_amount_review && !review_id;
    const [row] = await tx`update twiggy.carts set preview_id=gen_random_uuid(),
      preview=${tx.json({ data, review: pending })},expires_at=clock_timestamp()+interval '5 minutes'
      where owner_id=${uuidParam(tx, owner)} returning preview_id,expires_at`;
    return previewOutput.parse({
      ...data,
      confirmation_id: row.preview_id,
      expires_at: row.expires_at.toISOString(),
      next_action: pending ? "ACKNOWLEDGE_AMOUNT" : "CONFIRM_ORDER",
    });
  });
}
export function revokePreview(owner: string, id: string) {
  return asOwner(owner, async (tx) => {
    await tx`update twiggy.carts set preview=null,preview_id=null,expires_at=null
      where owner_id=${uuidParam(tx, owner)} and preview_id=${uuidParam(tx, id)}`;
  });
}

const milestones = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;
const seconds = [0, 15, 30, 60, 90];
const status = z.enum([...milestones, "CANCELLED"]);
export const orderOutput = z.object({
  order_id: z.uuid(),
  restaurant_name: z.string(),
  status,
  total: z.int(),
  eta_minutes: z.int(),
  remaining_seconds: z.int(),
  can_cancel: z.boolean(),
  items: cartOutput.shape.items,
  timeline: z.array(z.object({ status, at: z.string() })),
});
export function simulate(placed: Date, now: Date, cancelled?: Date) {
  const start = placed.getTime();
  const elapsed = ((cancelled ?? now).getTime() - start) / 1000;
  const timeline: { status: z.infer<typeof status>; at: string }[] =
    milestones.flatMap((status, i) =>
      seconds[i] <= elapsed
        ? [{ status, at: new Date(start + seconds[i] * 1000).toISOString() }]
        : [],
    );
  if (cancelled)
    timeline.push({ status: "CANCELLED", at: cancelled.toISOString() });
  return {
    timeline,
    status: timeline.at(-1)?.status ?? "PLACED",
    can_cancel: !cancelled && elapsed < 30,
    remaining_seconds: cancelled ? 0 : Math.max(0, Math.ceil(90 - elapsed)),
  };
}
type OrderRow = {
  id: string;
  snapshot: unknown;
  placed_at: Date;
  cancelled_at?: Date;
  observed: Date;
};
function result(row: OrderRow) {
  const { restaurant_name, total, items, eta_minutes } = snapshot.parse(
    row.snapshot,
  );
  return orderOutput.parse({
    order_id: row.id,
    restaurant_name,
    total,
    items,
    eta_minutes,
    ...simulate(row.placed_at, row.observed, row.cancelled_at),
  });
}
export function place(
  owner: string,
  { confirmation_id: id }: z.infer<typeof placeInput>,
) {
  return asOwner(owner, async (tx) => {
    const { data, review } = await checkout(tx, owner, id);
    requireRule(
      review === false,
      "AMOUNT",
      "Acknowledge the amount and confirm a new preview first.",
    );
    const [row] = await tx<
      OrderRow[]
    >`insert into twiggy.orders(owner_id,confirmation_id,snapshot)
      select owner_id,preview_id,preview->'data' from twiggy.carts
      where owner_id=${uuidParam(tx, owner)} and preview_id=${uuidParam(tx, id)} and expires_at>clock_timestamp()
      returning *,clock_timestamp() as observed`;
    requireRule(row, "EXPIRED", "Request a fresh preview.");
    await persist(tx, owner, new Map(), {});
    return result({ ...row, snapshot: data });
  });
}
export function order(
  owner: string,
  { order_id: id }: z.infer<typeof orderInput>,
  cancel = false,
) {
  return asOwner(owner, async (tx) => {
    if (cancel) {
      await tx`select id from twiggy.orders where owner_id=${uuidParam(tx, owner)} and id=${uuidParam(tx, id)} for update`;
      await tx`update twiggy.orders set cancelled_at=statement_timestamp()
        where owner_id=${uuidParam(tx, owner)} and id=${uuidParam(tx, id)} and cancelled_at is null
        and statement_timestamp()<placed_at+interval '30 seconds'`;
    }
    const [row] = await tx<
      OrderRow[]
    >`select *,clock_timestamp() as observed from twiggy.orders
      where owner_id=${uuidParam(tx, owner)} and id=${uuidParam(tx, id)}`;
    requireRule(row, "NOT_FOUND", "Order unavailable.");
    return result(row);
  });
}

// Keep every in-flight delivery and the most recent receipts, even after reload.
// Use a single owner-scoped read instead of one tracking request per order.
export function trackingOrders(owner: string) {
  return asOwner(owner, async (tx) => {
    const id = uuidParam(tx, owner);
    const rows = await tx<OrderRow[]>`
      select id,snapshot,placed_at,cancelled_at,statement_timestamp() as observed
      from twiggy.orders where owner_id=${id} and (
        placed_at > statement_timestamp() - ${seconds.at(-1)!} * interval '1 second'
        or id in (select id from twiggy.orders where owner_id=${id}
          order by placed_at desc,id desc limit 8)
      ) order by placed_at desc,id desc`;
    return rows.map(result);
  });
}

export function orderHistory(owner: string, page: number) {
  const size = 8;
  return asOwner(owner, async (tx) => {
    const rows = await tx<
      OrderRow[]
    >`select id, snapshot, placed_at, cancelled_at, clock_timestamp() as observed
      from twiggy.orders where owner_id=${uuidParam(tx, owner)}
      order by placed_at desc, id desc limit ${size + 1} offset ${(page - 1) * size}`;
    const orders = rows.slice(0, size).map((row) => {
      const { restaurant_name, items, total } = snapshot.parse(row.snapshot);
      return {
        id: row.id,
        restaurant: restaurant_name,
        placed: row.placed_at.toISOString(),
        status: simulate(row.placed_at, row.observed, row.cancelled_at).status,
        total,
        items: items.map(({ name, quantity }) => ({ name, quantity })),
      };
    });
    return { orders, more: rows.length > size };
  });
}
