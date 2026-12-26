import { run } from "./env";
import { ok, rejects } from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { Client } from "pg";
import { asOwner, closeDb, db, required } from "../lib/db";
import { databaseConfig } from "../lib/database-config";

async function compareCatalogue(admin: Client) {
  for (const table of ["restaurants", "dishes"] as const) {
    const rows: {id: string}[] = JSON.parse(await readFile(`twiggy_genie_v1/${table}.json`, "utf8"));
    const source = new Map(rows.map(row => [row.id, row]));
    const { rows: stored } = await admin.query(table === "restaurants"
      ? "select * from twiggy.restaurants"
      : `select id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens,
                price_paise / 100.0 as price, prep_minutes, rating from twiggy.dishes`);
    ok(source.size === rows.length && stored.length === rows.length, `Unexpected ${table} count`);
    for (const row of stored) {
      if (table === "dishes") row.price = Number(row.price);
      ok(isDeepStrictEqual(row, source.get(row.id)), `Catalogue mismatch for ${row.id}`);
    }
    console.log(`Matched all fields for ${stored.length} ${table}.`);
  }
}

run(async () => {
  const config = databaseConfig(required("MIGRATION_DATABASE_URL"), "migration");
  const admin = new Client({ ...config, connectionTimeoutMillis: 10000 });
  try {
    await admin.connect();
    await admin.query("begin read only");
    await compareCatalogue(admin);
    if (config.ssl) {
      const { rows } = await admin.query(`select 1 from pg_roles
        where rolname in ('anon','authenticated','service_role')
        and (has_schema_privilege(rolname,'twiggy','usage')
          or has_schema_privilege(rolname,'twiggy_graph','usage'))`);
      ok(rows.length === 0, "Unexpected API access to private schemas");
    }
    await admin.query("commit");
    const [role] = await db()`select
      pg_has_role(current_user,'twiggy_runtime','usage') as member,
      rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication as privileged,
      has_schema_privilege('twiggy','create') or has_schema_privilege('twiggy_graph','create') as ddl,
      has_table_privilege('twiggy.dishes','update') as catalogue_write,
      has_table_privilege('twiggy_graph.checkpoint_migrations','update') as migrations,
      row_security_active('twiggy.profiles') and row_security_active('twiggy.carts')
        and row_security_active('twiggy.orders') and row_security_active('twiggy.edit_receipts')
        and row_security_active('twiggy.users') and row_security_active('twiggy.credentials')
        and row_security_active('twiggy.cart_lines') and row_security_active('twiggy.conversations') as isolated
      from pg_roles where rolname=current_user`;
    ok(role.member && role.isolated && !role.privileged && !role.ddl &&
      !role.catalogue_write && !role.migrations, "Unexpected runtime privileges");
    await rejects(db()`select description from twiggy.restaurants limit 1`, { code: "42501" });
    const [counts] = await db()`select count(*)::int as dishes, count(distinct restaurant_id)::int as menus,
      count(*) filter (where spice_level=0)::int as mild from twiggy.dishes`;
    ok(counts.dishes === 3000 && counts.menus === 120 && counts.mild === 430);
    console.log("Restricted runtime, row policies, description denial and catalogue totals passed.");
    await Promise.all(Array.from({ length: 12 }, async () => {
      const owner = randomUUID();
      await asOwner(owner, async tx => {
        const [result] = await tx`select current_setting('twiggy.owner') as owner,
          (select count(*)::int from twiggy.profiles) as visible`;
        ok(result.owner === owner && result.visible === 0, "Unexpected pooled transaction identity");
      });
    }));
    const [result] = await db()`select nullif(current_setting('twiggy.owner',true),'') is null as cleared`;
    ok(result.cleared, "Transaction owner leaked");
    console.log("12 concurrent owner transactions passed. No residual owner detected.");
  } finally {
    await Promise.all([admin.end(), closeDb()]);
  }
});
