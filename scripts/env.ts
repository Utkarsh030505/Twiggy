import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

export function run(task: () => Promise<void>) {
  task().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unexpected error";
    console.error(message.replace(/(postgres(?:ql)?:\/\/|key=|Bearer )\S+/gi, "[redacted]"));
    process.exitCode = 1;
  });
}
