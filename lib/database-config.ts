import { readFileSync } from "node:fs";
import { join } from "node:path";

// Both SQL drivers must use the same trust root, including the LangGraph saver.
export function databaseConfig(raw: string, purpose: "runtime" | "migration") {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid database URL");
  }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Expected a PostgreSQL connection string");
  }
  // pg can replace the entire TLS configuration with URI options.
  url.searchParams.delete("sslmode");
  if (url.search || url.hash) throw new Error("Use a database URL without extra options");
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (local) return { connectionString: url.href, ssl: false as const };
  if (!/^db\.[a-z0-9-]+\.supabase\.co$/.test(url.hostname) &&
      !url.hostname.endsWith(".pooler.supabase.com")) {
    throw new Error("Expected a Supabase host or a loopback database");
  }
  if (purpose === "runtime" && url.username.split(".")[0] !== "twiggy_server") {
    throw new Error("Hosted DATABASE_URL must use the restricted twiggy_server login");
  }
  return {
    connectionString: url.href,
    ssl: {
      ca: readFileSync(join(process.cwd(), "db/supabase-root-2021.crt"), "utf8"),
      servername: url.hostname,
      rejectUnauthorized: true,
    },
  };
}
