import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { required } from "./db";

export { sameOrigin } from "./origin";

// Keep the session in HTTP-only cookies. Validate it with Auth for every profile request.
export async function authClient() {
  const jar = await cookies();
  const supabase = createServerClient(required("SUPABASE_URL"), required("SUPABASE_PUBLISHABLE_KEY"), {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        for (const { name, value, options } of values) {
          jar.set(name, value, {
            ...options, httpOnly: true, sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
          });
        }
      },
    },
  });
  return supabase.auth;
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
