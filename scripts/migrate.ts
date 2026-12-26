import { run } from "./env";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { required } from "../lib/db";

run(async () => {
  const url = required("MIGRATION_DATABASE_URL");
  const admin = postgres(url, { max: 1, onnotice: () => {} });
  const saver = PostgresSaver.fromConnString(url, { schema: "twiggy_graph" });
  try {
    const migration = await readFile("db/001_foundation.sql", "utf8");
    await admin.begin(async tx => { await tx.unsafe(migration).simple(); });
    await saver.setup();
    await admin`grant select, insert, update, delete on all tables in schema twiggy_graph to twiggy_runtime`;
    await admin`revoke all on twiggy_graph.checkpoint_migrations from twiggy_runtime`;
    console.log("Commerce and checkpoint schemas ready.");
  } finally {
    await Promise.all([saver.end(), admin.end()]);
  }
});
