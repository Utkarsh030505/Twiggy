import { authClient, json } from "../../../../lib/auth";
import { orderHistory } from "../../../../lib/orders";

export async function GET(request: Request) {
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000000)
    return json({ error: "Invalid page." }, 400);
  if (!request.headers.has("cookie"))
    return json({ error: "Sign in first." }, 401);
  try {
    const auth = await authClient();
    const {
      data: { user },
      error,
    } = await auth.getUser();
    if (error || !user) return json({ error: "Sign in again." }, 401);
    return json(await orderHistory(user.id, page));
  } catch {
    return json(
      { error: "Could not load your orders. Please try again." },
      503,
    );
  }
}
