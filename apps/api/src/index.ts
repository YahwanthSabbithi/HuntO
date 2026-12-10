import { log } from "@repo/logger";
import { loadEnvFiles } from "./load-env";
import { start } from "./boot";

loadEnvFiles();

start().catch((error: unknown) => {
  log(error instanceof Error ? error.message : "API failed to start");
  process.exit(1);
});
