/** Creates or extends Axivley's annotation manifest from the selected benchmark catalog. */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { atomicWrite, CliError, fileInfo, isMain, jsonText, readJson, requireValue, runCli, withBenchmarkModules } from "./benchmark-files.mjs";

async function main() {
  const { values } = parseArgs({ options: {
    target: { type: "string" }, out: { type: "string" }, "fallback-squat-only": { type: "boolean" },
    "preserve-existing": { type: "boolean" }, force: { type: "boolean" },
  } });
  const { target, out, force, "fallback-squat-only": fallback = false, "preserve-existing": preserve } = values;
  requireValue(out && ["dev-tuning", "held-out"].includes(target), "Use --target dev-tuning|held-out and --out <path>.");
  requireValue(!fallback || target === "held-out", "The squat-only fallback applies to held-out.");
  requireValue(!(force && preserve), "Choose --force or --preserve-existing.");
  const destination = resolve(out);
  const info = await fileInfo(destination);
  requireValue(!info || (info.isFile() && (preserve || force)), "Output exists. Use --preserve-existing or --force on a regular file.");
  await withBenchmarkModules(async load => {
    const [{ scaffoldManifest }, { parseAnnotationManifest }] = await Promise.all([load("catalog"), load("manifest")]);
    let manifest;
    try {
      const existing = preserve && info ? (await readJson(destination)).value : undefined;
      if (preserve && info) parseAnnotationManifest(existing);
      manifest = scaffoldManifest(target, fallback, existing);
    } catch {
      throw new CliError("Could not scaffold a valid manifest. Check existing annotations and catalog requests.");
    }
    await mkdir(dirname(destination), { recursive: true });
    if (force || preserve && info) await atomicWrite(destination, jsonText(manifest));
    else await writeFile(destination, jsonText(manifest), { flag: "wx" });
    console.log(`Wrote ${manifest.cases.length} annotation cases.`);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Manifest setup");
