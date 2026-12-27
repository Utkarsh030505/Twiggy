import { z } from "zod";
import { asOwner, textParam, uuidParam, type Tx } from "./db";
import {
  buyerSchema,
  catalogue,
  item,
  effective,
  narrow,
  requireRule,
  restrictions,
  violation,
  type Limits,
} from "./menu";

const dishId = z.string().regex(/^D\d{4}$/);
const qty = z.int().min(1).max(100);
export const editInput = z.strictObject({
  dish_id: dishId,
  restaurant_id: z
    .string()
    .regex(/^R\d{3}$/)
    .optional(),
  quantity: qty.optional(),
  operation: z.enum(["add", "set", "remove", "swap"]).optional(),
  previous_dish_id: dishId.optional(),
  expected_revision: z.int().nonnegative().optional(),
  operation_id: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe("Reuse for retries of the same edit"),
  constraints: restrictions.optional(),
});
export const cartOutput = z.object({
  revision: z.int(),
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  items: z.array(item.extend({ quantity: qty, subtotal: z.int() })),
  total: z.int(),
  eta_minutes: z.int(),
  constraints: restrictions,
  requires_amount_review: z.boolean(),
  issues: z.array(z.string()),
});
export type Cart = z.infer<typeof cartOutput>;
type Edit = z.infer<typeof editInput>;

export async function context(tx: Tx, owner: string) {
  // Serialize edits and checkout before inspecting a receipt or a pending preview.
  const [row] =
    await tx`select revision,constraints_json,preview_id,preview from twiggy.carts
    where owner_id=${uuidParam(tx, owner)} for update`;
  requireRule(row, "NO_CART", "Complete your profile first.");
  await tx`select pg_advisory_xact_lock_shared(825401)`;
  // Read the lines only after acquiring the cart lock. A competing edit may
  // have committed while the lock was pending, so this needs a new snapshot.
  const lines = await tx`select
    p.city,p.lat,p.lng,p.address,p.revision,p.diet,p.allergens,p.budget_paise/100 budget,
    l.dish_id,l.quantity from twiggy.profiles p
    left join twiggy.cart_lines l on l.owner_id=p.owner_id
    where p.owner_id=${uuidParam(tx, owner)} for share of p`;
  const profile = buyerSchema.parse(lines[0]);
  return {
    row,
    profile,
    lines: new Map<string, number>(
      lines.filter((r) => r.dish_id).map((r) => [r.dish_id, r.quantity]),
    ),
    limits: restrictions.parse(row.constraints_json),
  };
}
type Context = Awaited<ReturnType<typeof context>>;

export async function buildCart(tx: Tx, c: Context): Promise<Cart> {
  const { lines, profile, limits } = c;
  const rows = lines.size
    ? await catalogue(tx, profile, { ids: [...lines.keys()] })
    : [];
  requireRule(rows.length === lines.size, "NOT_FOUND", "Unknown dish.");
  const restaurant = rows[0]?.restaurant;
  const l = effective(profile, limits);
  const issues = new Set<string>();
  const items = rows.map(({ restaurant: r, dish }) => {
    requireRule(
      r.id === restaurant.id,
      "MIXED",
      "Remove the current restaurant's items first.",
    );
    if (!r.is_open) issues.add("CLOSED");
    if (r.city !== profile.city) issues.add("CITY");
    const issue = violation(dish, l);
    if (issue) issues.add(issue);
    const quantity = qty.parse(lines.get(dish.id));
    return { ...dish, quantity, subtotal: dish.price * quantity };
  });
  const total = items.reduce((n, i) => n + i.subtotal, 0);
  if (total > l.max_price!) issues.add("BUDGET");
  return cartOutput.parse({
    revision: c.row.revision,
    items,
    total,
    restaurant_id: restaurant?.id ?? null,
    restaurant_name: restaurant?.name ?? null,
    eta_minutes: Math.max(0, ...items.map((i) => i.eta_minutes)),
    constraints: limits,
    requires_amount_review: total > 2000,
    issues: [...issues],
  });
}
export function validateCart(cart: Cart) {
  requireRule(
    !cart.issues.length,
    cart.issues[0],
    `Blocked by ${cart.issues.join(", ")}. Projected total ₹${cart.total}. Change the selection.${cart.requires_amount_review ? " Extra amount review required above ₹2,000." : ""}`,
  );
}
export function view(owner: string) {
  return asOwner(owner, async (tx) => buildCart(tx, await context(tx, owner)));
}
export async function persist(
  tx: Tx,
  owner: string,
  lines: Map<string, number>,
  limits: Limits,
) {
  await tx`delete from twiggy.cart_lines where owner_id=${uuidParam(tx, owner)}`;
  if (!lines.size)
    await tx`delete from twiggy.group_links where owner_id=${uuidParam(tx, owner)}`;
  if (lines.size)
    await tx`insert into twiggy.cart_lines ${tx([...lines].map(([dish_id, quantity]) => ({ owner_id: owner, dish_id, quantity })))}`;
  await tx`update twiggy.carts set revision=revision+1,constraints_json=${tx.json(limits)},
    preview_id=null,preview=null,expires_at=null where owner_id=${uuidParam(tx, owner)}`;
}
export function edit(owner: string, input: Edit) {
  return asOwner(owner, async (tx) => {
    const c = await context(tx, owner);
    return editLocked(tx, owner, c, input);
  });
}
export async function editLocked(
  tx: Tx,
  owner: string,
  c: Context,
  input: Edit,
) {
  const {
    operation: op = "add",
    dish_id: id,
    quantity,
    previous_dish_id: old,
    operation_id: key,
  } = input;
  if (key) {
    const [receipt] =
      await tx`select request=${tx.json(input)}::jsonb as same,result from twiggy.edit_receipts
        where owner_id=${uuidParam(tx, owner)} and operation_id=${textParam(tx, key)}`;
    if (receipt) {
      requireRule(
        receipt.same,
        "CONFLICT",
        "Operation ID already used for another edit.",
      );
      return cartOutput.parse(receipt.result);
    }
  }
  requireRule(
    input.expected_revision === undefined ||
      input.expected_revision === c.row.revision,
    "STALE",
    "Read the latest cart first.",
  );
  requireRule(
    (op === "swap") === !!old,
    "INVALID",
    "Provide previous_dish_id only for a swap.",
  );
  const lines = c.lines;
  const current = lines.get(id) ?? 0;
  if (op === "remove") {
    requireRule(
      !quantity && lines.delete(id),
      "INVALID",
      "Remove an existing line without a quantity.",
    );
  } else if (op === "swap") {
    requireRule(
      old && lines.has(old) && !current,
      "INVALID",
      "Swap an existing line for a new dish.",
    );
    lines.set(id, quantity ?? lines.get(old)!);
    lines.delete(old);
  } else {
    const count = (op === "add" ? current : 0) + (quantity ?? 1);
    requireRule(count <= 100, "QUANTITY", "Maximum 100 per dish.");
    lines.set(id, count);
  }
  c.limits = lines.size ? narrow(c.limits, input.constraints ?? {}) : {};
  c.row.revision++;
  const cart = await buildCart(tx, c);
  if (input.restaurant_id) {
    const [match] =
      await tx`select 1 from twiggy.dishes where id=${id} and restaurant_id=${input.restaurant_id}`;
    requireRule(match, "MISMATCH", "Dish does not belong to this restaurant.");
  }
  if (op !== "remove") validateCart(cart);
  if (op === "swap")
    await tx`delete from twiggy.group_links where owner_id=${uuidParam(tx, owner)} and restaurant_id<>${cart.restaurant_id}`;
  await persist(tx, owner, lines, c.limits);
  if (key)
    await tx`insert into twiggy.edit_receipts values (${uuidParam(tx, owner)},${textParam(tx, key)},${tx.json(input)},${tx.json(cart)})`;
  return cart;
}
