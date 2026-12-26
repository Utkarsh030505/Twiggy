import postgres from "postgres";

export type Tx = postgres.TransactionSql;

export function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

let connection: postgres.Sql | undefined;

export function db() {
  return connection ??= postgres(required("DATABASE_URL"), {
    max: 3, prepare: false, idle_timeout: 15, connect_timeout: 8,
  });
}

export function asOwner<T>(owner: string, work: (tx: Tx) => Promise<T>) {
  return db().begin(async tx => {
    await tx`select set_config('twiggy.owner', ${owner}, true)`;
    return work(tx);
  });
}

export async function closeDb() {
  await connection?.end();
  connection = undefined;
}
