/**
 * Runs Axivley's Next.js commands with telemetry disabled and identifies final benchmark builds by
 * commit.
 */

import { randomUUID } from "node:crypto";
import { gitState, runCli } from "./benchmark-files.mjs";

process.env.NEXT_TELEMETRY_DISABLED = "1";

const finalBuild = process.argv.indexOf("--kinema-final", 2);
if (finalBuild !== -1 && process.argv[2] === "build") {
  await runCli(async () => {
    const commit = await gitState(true);
    process.env.NEXT_DEPLOYMENT_ID = `kinema-${commit}-${randomUUID().replaceAll("-", "")}`;
    process.argv.splice(finalBuild, 1);
    await import("next/dist/bin/next");
  }, "Axivley final build");
} else {
  await import("next/dist/bin/next");
}
