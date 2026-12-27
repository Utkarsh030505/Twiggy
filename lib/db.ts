import postgres from "postgres";
import { databaseConfig } from "./database-config";

export type Tx = postgres.TransactionSql;

export function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

let connection: postgres.Sql | undefined;

export function db() {
  if (connection) return connection;
  const { connectionString, ssl } = databaseConfig(required("DATABASE_URL"), "runtime");
  connection = postgres(connectionString, {
    ssl, max: 3, prepare: false, max_pipeline: 1, idle_timeout: 15, connect_timeout: 8,
  });
  return connection;
}

// Explicit built-in PostgreSQL type IDs avoid a parameter-description round trip
// on the transaction pooler without enabling named prepared statements.
export const uuidParam = (tx: Tx, value: string) => tx.typed(value, 2950);
export const textParam = (tx: Tx, value: string) => tx.typed(value, 25);

export function asOwner<T>(owner: string, work: (tx: Tx) => Promise<T>) {
  return db().begin(async tx => {
    await tx`select set_config('twiggy.owner', ${textParam(tx, owner)}, true)`;
    return work(tx);
  });
}

export async function closeDb() {
  await connection?.end();
  connection = undefined;
}
