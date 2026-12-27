import { run } from "./env";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { required } from "../lib/db";
import { databaseConfig } from "../lib/database-config";
import { Pool } from "pg";

run(async () => {
  const config = databaseConfig(required("MIGRATION_DATABASE_URL"), "migration");
  const admin = postgres(config.connectionString, { ssl: config.ssl, max: 1, onnotice: () => {} });
  const saver = new PostgresSaver(new Pool({ ...config, max: 1 }), undefined, { schema: "twiggy_graph" });
  try {
    for (const file of ["001_foundation.sql", "002_commerce.sql", "003_genie.sql", "004_groups.sql"]) {
      const migration = await readFile("db/" + file, "utf8");
      await admin.begin(async tx => { await tx.unsafe(migration).simple(); });
    }
    await saver.setup();
    await admin`grant select, insert, update, delete on all tables in schema twiggy_graph to twiggy_runtime`;
    await admin`revoke all on twiggy_graph.checkpoint_migrations from twiggy_runtime`;
    console.log("Commerce and checkpoint schemas ready.");
  } finally {
    await Promise.all([saver.end(), admin.end()]);
  }
});
