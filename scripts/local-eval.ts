import "./env";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { required } from "../lib/db";
import { run } from "./env";

run(async () => {
  for (const key of ["DATABASE_URL", "SUPABASE_URL"]) {
    if (new URL(required(key)).hostname !== "127.0.0.1")
      throw Error("Loopback services required");
  }
  const live = process.argv.includes("--live");
  const env = {
    ...process.env,
    MIGRATION_DATABASE_URL: "",
    GEMINI_API_KEY: live ? required("GEMINI_API_KEY") : "",
    TWIGGY_FIXTURES: live ? "0" : "1",
  };
  const base = "http://127.0.0.1:3591";
  if (await fetch(base).catch(() => null)) throw Error("Test port occupied");
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3591",
    ],
    { env, windowsHide: true, stdio: "inherit" },
  );
  try {
    for (let i = 0; i < 50; i++) {
      if (server.exitCode !== null) throw Error("Server failed");
      if ((await fetch(base).catch(() => null))?.ok) break;
      await sleep(250);
    }
    if (server.exitCode !== null) throw Error("Server stopped");
    const runner = spawn(
      process.execPath,
      ["--import", "tsx", "scripts/evaluate.ts", base, "40"],
      {
        env: { ...env, GEMINI_API_KEY: "" },
        windowsHide: true,
        stdio: "inherit",
      },
    );
    const [code] = await once(runner, "exit");
    if (code !== 0) throw Error("Evaluation failed");
  } finally {
    server.kill();
  }
});
