import { createHash } from "node:crypto";
import { z } from "zod";
import { authClient, json, sameOrigin } from "../../../lib/auth";
import { authenticateBearer } from "../../../lib/identity";
import { asOwner, uuidParam } from "../../../lib/db";
import { CommerceError } from "../../../lib/menu";
import { preview, place, revokePreview } from "../../../lib/orders";
import { view, cartOutput } from "../../../lib/cart";

const ref = z.string().regex(/^[a-f0-9]{64}$/);
const action = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("preview") }),
  z.strictObject({
    action: z.literal("amount"),
    ref,
    total: z.int().positive(),
  }),
  z.strictObject({ action: z.literal("place"), ref }),
  z.strictObject({ action: z.literal("stop"), ref }),
]);
const reference = (id: string) =>
  createHash("sha256")
    .update("cart:" + id)
    .digest("hex");

export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth && !sameOrigin(req)) return json({ error: "Invalid origin" }, 403);
  const input = action.safeParse(await req.json().catch(() => null));
  if (!input.success) return json({ error: "Invalid checkout request." }, 400);
  try {
    const owner = auth
      ? await authenticateBearer(auth)
      : (await (await authClient()).getUser()).data.user?.id;
    if (!owner) return json({ error: "Sign in again to check out." }, 401);
    const data = input.data;
    let id: string | undefined;
    if (data.action !== "preview") {
      const [row] = await asOwner(
        owner,
        (tx) =>
          tx`select preview_id from twiggy.carts where owner_id=${uuidParam(tx, owner)}`,
      );
      if (!row?.preview_id || reference(row.preview_id) !== data.ref)
        return json(
          { error: "Your cart changed. Reopen it to review the latest total." },
          409,
        );
      id = row.preview_id;
      // Commerce rechecks the same ID under the cart lock before any mutation.
      if (data.action === "stop") {
        await revokePreview(owner, row.preview_id);
        return json({ stopped: true });
      }
      if (data.action === "place") {
        const order = await place(owner, { confirmation_id: row.preview_id });
        return json({ order, cart: await view(owner) });
      }
    }
    const {
      confirmation_id,
      expires_at,
      next_action,
      address,
      city,
      ...snapshot
    } = await preview(
      owner,
      data.action === "amount"
        ? { review_id: id, acknowledged_total: data.total }
        : {},
    );
    return json({
      cart: cartOutput.parse(snapshot),
      review: {
        ref: reference(confirmation_id),
        expires: expires_at,
        amount: next_action === "ACKNOWLEDGE_AMOUNT",
        address,
        city,
        revision: snapshot.revision,
      },
    });
  } catch (error) {
    if (error instanceof CommerceError)
      return json({ error: error.message }, 409);
    return json(
      {
        error:
          "Couldn’t verify checkout. Check your order history before trying again.",
      },
      503,
    );
  }
}
