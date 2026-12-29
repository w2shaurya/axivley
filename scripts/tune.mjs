/**
 * Runs Axivley's knee-offset sensitivity sweep on generated cases or explicitly selected
 * development and tuning data.
 */

import { mkdir, open, readFile, realpath, unlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const allowedSplits = ["development", "tuning"];
const usage = "Use tune.mjs (--synthetic | --manifest <path>) [--splits development,tuning] [--report <stem>].";
const knownErrors = new Set([
  usage,
  "Held-out data is outside the tuning runner scope.",
  "Tuning requires explicit development or tuning splits.",
  "Expected an annotations.v1 manifest with at least one case.",
  "No cases match the requested tuning splits.",
  "Invalid annotation split.",
  "Annotation split conflicts with the catalog.",
  "Held-out catalog IDs require an explicit held-out split.",
  "The requested movement differs from the pose export.",
  "Use a report stem of up to 64 letters, digits, underscores, or hyphens.",
  "Could not read the tuning annotation manifest.",
  "A tuning case references a pose export outside the manifest directory.",
  "Could not create both private tuning reports. Choose a new report name and check the report directory.",
]);

function args() {
  let values;
  try {
    ({ values } = parseArgs({ options: { synthetic: { type: "boolean" }, manifest: { type: "string" },
      splits: { type: "string", multiple: true }, report: { type: "string" } } }));
  } catch {
    throw new Error(usage);
  }
  const splits = values.splits === undefined ? allowedSplits : values.splits.flatMap(value => value.split(","));
  if (Boolean(values.synthetic) === Boolean(values.manifest) || (values.splits?.length ?? 0) > 1) throw new Error(usage);
  if (values.report !== undefined && !/^[a-z0-9][a-z0-9_-]{0,63}$/iu.test(values.report)) {
    throw new Error("Use a report stem of up to 64 letters, digits, underscores, or hyphens.");
  }
  return { ...values, splits: [...new Set(splits)] };
}

function within(directory, target) {
  const path = relative(directory, target);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
}

async function readPose(directory, path) {
  if (path === null) return { failure: "unextracted" };
  const outside = "A tuning case references a pose export outside the manifest directory.";
  const resolved = resolve(directory, path);
  if (!within(directory, resolved)) throw new Error(outside);
  let actual;
  try {
    actual = await realpath(resolved);
  } catch (error) {
    return { failure: ["ENOENT", "ENOTDIR"].includes(error.code) ? "pose_missing" : "pose_unreadable" };
  }
  if (!within(directory, actual)) throw new Error(outside);
  if (!/\.json$/iu.test(actual)) return { failure: "pose_invalid" };
  try {
    return { pose: await readJson(actual) };
  } catch (error) {
    if (error instanceof SyntaxError) return { failure: "pose_invalid" };
    return { failure: ["ENOENT", "ENOTDIR"].includes(error.code) ? "pose_missing" : "pose_unreadable" };
  }
}

/** Select eligible requests before reading pose files and reuse each parsed input for shared paths. */
async function loadCases(manifest, splits, selectTuningCases) {
  let path, annotations;
  try {
    path = await realpath(resolve(manifest));
    if (!/\.json$/iu.test(path)) throw new Error();
    annotations = await readJson(path);
  } catch {
    throw new Error("Could not read the tuning annotation manifest.");
  }
  const selected = selectTuningCases(annotations, splits);
  const directory = dirname(path);
  const poses = new Map();
  const cases = [];
  for (const entry of selected) {
    if (!poses.has(entry.posePath)) poses.set(entry.posePath, await readPose(directory, entry.posePath));
    cases.push({ entry, input: poses.get(entry.posePath) });
  }
  return cases;
}

async function reportDirectory() {
  let directory = await realpath(root);
  for (const part of ["benchmarks", "private", "reports"]) {
    const next = join(directory, part);
    await mkdir(next).catch(error => { if (error.code !== "EEXIST") throw error; });
    if (relative(next, await realpath(next)) !== "") throw new Error();
    directory = next;
  }
  return directory;
}

/**
 * Create paired tuning reports under private storage and remove newly created files if the write
 * fails.
 */
async function writeReports(stem, json, markdown) {
  const created = [];
  try {
    const directory = await reportDirectory();
    for (const [suffix, contents] of [["json", json], ["md", markdown]]) {
      const path = join(directory, `${stem}.${suffix}`);
      const file = await open(path, "wx");
      created.push(path);
      try {
        await file.writeFile(contents);
      } finally {
        await file.close();
      }
    }
  } catch {
    await Promise.allSettled(created.map(path => unlink(path)));
    throw new Error("Could not create both private tuning reports. Choose a new report name and check the report directory.");
  }
}

async function main() {
  const { synthetic, manifest, splits, report: stem } = args();
  const server = await createServer({ root, configFile: false, logLevel: "silent", resolve: { tsconfigPaths: true },
    server: { middlewareMode: true, watch: null, ws: false }, appType: "custom" });
  try {
    const { buildTuningReport, formatTuningMarkdown, selectTuningCases, syntheticTuningCases } =
      await server.ssrLoadModule("/src/lib/benchmark/tune.ts");
    const { normalizeBenchmarkSplit } = await server.ssrLoadModule("/src/lib/benchmark/manifest.ts");
    const selection = splits.map(normalizeBenchmarkSplit);
    if (selection.includes("held-out")) throw new Error("Held-out data is outside the tuning runner scope.");
    if (selection.some(split => !allowedSplits.includes(split))) throw new Error("Tuning requires explicit development or tuning splits.");
    const cases = synthetic ? syntheticTuningCases().filter(({ entry }) => selection.includes(entry.split))
      : await loadCases(manifest, selection, selectTuningCases);
    const report = buildTuningReport(cases);
    const markdown = formatTuningMarkdown(report);
    const json = `${JSON.stringify(report, null, 2)}\n`;
    if (stem) await writeReports(stem, json, markdown);
    else process.stdout.write(`${markdown}\n\`\`\`json\n${json}\`\`\`\n`);
    if (!report.parityPassed) {
      process.stderr.write(report.aggregate[0].comparedCases === 0 ? "No eligible cases were compared.\n"
        : `Rep count or timing differed from the ${report.baselinePct}% baseline.\n`);
      process.exitCode = 1;
    }
  } finally {
    await server.close();
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error && (knownErrors.has(error.message) || /^(?:Invalid annotation case|Duplicate clip and protocol in case|Conflicting (?:pose paths|splits) for one clip in case) \d+\.$/u.test(error.message))
    ? error.message : "Tuning failed. Check the arguments and annotation inputs.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
