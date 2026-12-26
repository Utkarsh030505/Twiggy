import { X509Certificate } from "node:crypto";
import { expect, it } from "vitest";
import { databaseConfig } from "../lib/database-config";

const pool = "postgres://twiggy_server.demo:example@aws-0-demo.pooler.supabase.com:6543/postgres";
const direct = "postgres://postgres:example@db.demo.supabase.co:5432/postgres";

it.each([["runtime", pool], ["migration", direct]] as const)(
  "verifies the hosted %s connection even when the URL requests weaker SSL",
  (purpose, url) => {
    const { ssl, connectionString } = databaseConfig(url + "?sslmode=disable", purpose);
    expect(connectionString).toBe(url);
    if (!ssl) throw new Error("Expected TLS");
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(ssl.servername).toBe(new URL(url).hostname);
    expect(new X509Certificate(ssl.ca).ca).toBe(true);
  },
);

it("rejects a hosted owner connection for runtime work", () => {
  expect(() => databaseConfig(direct, "runtime")).toThrow(/restricted/);
  expect(() => databaseConfig(pool.replace("twiggy_server", "postgres"), "runtime")).toThrow(/restricted/);
});

it("rejects hostile host names or connection overrides", () => {
  expect(() => databaseConfig(pool.replace(".com", ".com.example"), "runtime")).toThrow();
  expect(() => databaseConfig(pool + "?sslrootcert=alternate", "runtime")).toThrow();
  expect(() => databaseConfig(pool + "?user=postgres", "runtime")).toThrow();
});

it("allows a loopback database for offline tests", () => {
  expect(databaseConfig("postgres://localhost:5432/postgres", "runtime").ssl).toBe(false);
});
