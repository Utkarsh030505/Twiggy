import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { asOwner, required } from "./db";
import { databaseConfig } from "./database-config";

export function createCheckpointer() {
  const pool = new Pool({ ...databaseConfig(required("DATABASE_URL"), "runtime"),
    max: 2, idleTimeoutMillis: 15000, connectionTimeoutMillis: 8000 });
  return new PostgresSaver(pool, undefined, { schema: "twiggy_graph" });
}

export async function createConversation(owner: string): Promise<string> {
  return asOwner(owner, async tx => {
    const [row] = await tx`insert into twiggy.conversations (owner_id) values (${owner}) returning id`;
    return row.id;
  });
}

// The public conversation ID is never used as the saver key.
export async function threadConfig(owner: string, conversation: string) {
  return asOwner(owner, async tx => {
    const [row] = await tx`select thread_id from twiggy.conversations
      where id=${conversation} and owner_id=${owner}`;
    if (!row) throw new Error("Conversation not found");
    return { configurable: { thread_id: String(row.thread_id) } };
  });
}
