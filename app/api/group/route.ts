import { z } from "zod";
import { authClient, json, sameOrigin } from "../../../lib/auth";
import { authenticateBearer } from "../../../lib/identity";
import { hostGroup, guestGroup } from "../../../lib/groups";
import { CommerceError } from "../../../lib/menu";

const request = z.union([
  z.strictObject({ action: z.enum(["start", "close", "status"]) }),
  z.strictObject({
    key: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    add: z
      .strictObject({
        dish: z.string().regex(/^D\d{4}$/),
        revision: z.int().nonnegative(),
      })
      .optional(),
  }),
]);
export async function POST(req: Request) {
  const auth = req.headers.get("authorization");
  if (!auth && !sameOrigin(req)) return json({ error: "Invalid origin" }, 403);
  const input = request.safeParse(await req.json().catch(() => null));
  if (!input.success) return json({ error: "Invalid request" }, 400);
  try {
    const data = input.data;
    if ("key" in data) return json(await guestGroup(data.key, data.add));
    const owner = auth
      ? await authenticateBearer(auth)
      : (await (await authClient()).getUser()).data.user?.id;
    if (!owner) return json({ error: "Sign in again." }, 401);
    return json(await hostGroup(owner, data.action));
  } catch (e) {
    if (e instanceof CommerceError)
      return e.code === "LINK"
        ? json(
            { error: "This invite has ended. Ask the host for a new link." },
            410,
          )
        : json(
            {
              error:
                "The cart changed or this dish is unavailable. Refresh and try again.",
            },
            409,
          );
    return json({ error: "Group ordering is unavailable. Try again." }, 503);
  }
}
