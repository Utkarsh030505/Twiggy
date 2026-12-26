import { authClient, json, sameOrigin } from "../../../lib/auth";
import { readProfile, saveProfile } from "../../../lib/identity";
import { webProfile } from "../../../lib/profile";

async function handle(request: Request) {
  const editing = request.method === "PUT";
  if (editing && !sameOrigin(request)) return json({ error: "Invalid request origin" }, 403);
  if (!request.headers.has("cookie")) return json({ error: "Sign in first." }, 401);
  try {
    const auth = await authClient();
    const { data: { user }, error } = await auth.getUser();
    if (error || !user) return json({ error: "Sign in again to continue." }, 401);
    if (editing) {
      const profile = webProfile.safeParse(await request.json().catch(() => null));
      if (!profile.success) return json({ error: "Check the address, diet, allergens and budget." }, 400);
      await saveProfile(user.id, profile.data);
      return json({ email: user.email, profile: profile.data });
    }
    return json({ email: user.email, profile: await readProfile(user.id) });
  } catch {
    return json({ error: "Profile unavailable. Check the service connection and try again." }, 503);
  }
}

export { handle as GET, handle as PUT };
