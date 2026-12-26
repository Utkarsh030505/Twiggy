import { z } from "zod";
import { authClient, json, sameOrigin } from "../../../../lib/auth";

const credentials = z.strictObject({ email: z.email().max(254), password: z.string().min(8).max(128) });

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin" }, 403);
  const { action } = await context.params;
  if (!["signup", "login", "logout"].includes(action)) return json({ error: "Unknown action" }, 404);
  try {
    if (action === "logout") {
      const { error } = await (await authClient()).signOut({ scope: "local" });
      return error ? json({ error: "Could not sign out. Try again." }, 503) : json({ ok: true });
    }
    const input = credentials.safeParse(await request.json().catch(() => null));
    if (!input.success) return json({ error: "Enter an email and a password of 8 to 128 characters." }, 400);
    const auth = await authClient();
    const { data, error } = action === "signup"
      ? await auth.signUp(input.data)
      : await auth.signInWithPassword(input.data);
    if (error) {
      if (error.status === 429) return json({ error: "Too many attempts. Try again later." }, 429);
      if (!error.status || error.status >= 500) throw error;
      return json({ error: action === "signup"
        ? "Could not create the account. Check the email or try signing in."
        : "Check your email and password, then try again." }, 400);
    }
    return json({ verifyEmail: !data.session });
  } catch {
    return json({ error: "Sign-in is unavailable. Check the Supabase connection." }, 503);
  }
}
