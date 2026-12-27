import { randomBytes, createHash } from "node:crypto";
import { asOwner, db } from "./db";
import { buildCart, context, editLocked, validateCart } from "./cart";
import { catalogue, effective, requireRule, violation } from "./menu";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");
export function hostGroup(owner: string, action: "start" | "close" | "status") {
  return asOwner(owner, async (tx) => {
    const c = await context(tx, owner);
    const cart = await buildCart(tx, c);
    if (action === "close")
      await tx`delete from twiggy.group_links where owner_id=${owner}`;
    if (action === "start") {
      validateCart(cart);
      requireRule(cart.restaurant_id, "EMPTY", "Add a dish first.");
      const key = randomBytes(32).toString("base64url");
      await tx`insert into twiggy.group_links values (${owner},${hash(key)},${cart.restaurant_id},now()+interval '30 minutes') on conflict(owner_id) do update set digest=excluded.digest, restaurant_id=excluded.restaurant_id,expires_at=excluded.expires_at`;
      return { cart, key, active: true };
    }
    const [link] =
      await tx`select 1 from twiggy.group_links where owner_id=${owner} and expires_at>now()`;
    return { cart, active: !!link };
  });
}
export async function guestGroup(
  key: string,
  add?: { dish: string; revision: number },
) {
  const digest = hash(key);
  const owner = await db().begin(async (tx) => {
    await tx`select set_config('twiggy.invite',${digest},true)`;
    const [row] =
      await tx`select owner_id from twiggy.group_links where digest=${digest} and expires_at>now()`;
    return row?.owner_id as string | undefined;
  });
  requireRule(owner, "LINK", "Invite unavailable.");
  return asOwner(owner, async (tx) => {
    // Serialize revocation, placement and additions before rechecking the capability.
    const c = await context(tx, owner);
    const [link] =
      await tx`select restaurant_id from twiggy.group_links where owner_id=${owner} and digest=${digest} and expires_at>clock_timestamp()`;
    requireRule(link && c.lines.size, "LINK", "Invite unavailable.");
    const cart = add
      ? await editLocked(tx, owner, c, {
          dish_id: add.dish,
          restaurant_id: link.restaurant_id,
          expected_revision: add.revision,
        })
      : await buildCart(tx, c);
    requireRule(
      cart.restaurant_id === link.restaurant_id,
      "LINK",
      "Invite unavailable.",
    );
    validateCart(cart);
    const limits = effective(c.profile, c.limits);
    const rows = await catalogue(tx, c.profile, {
      restaurant: link.restaurant_id,
    });
    const dishes = rows
      .filter(({ dish }) => !violation(dish, limits))
      .map(({ dish }) => ({
        id: dish.id,
        name: dish.name,
        price: dish.price,
        allergens: dish.allergens,
        diet: dish.veg_type,
        quantity: c.lines.get(dish.id) ?? 0,
        available:
          cart.total + dish.price <= (limits.max_price ?? c.profile.budget),
      }));
    return {
      restaurant: cart.restaurant_name,
      revision: cart.revision,
      dishes,
    };
  });
}
