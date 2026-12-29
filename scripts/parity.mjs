/** Compares Axivley's browser attempt snapshots with offline replay and records missing pairs. */

import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { digest, fileInfo, isMain, readJson, readManifest, requireValue, runCli, withBenchmarkModules } from "./benchmark-files.mjs";
import { caseKey, checkOutputs, latestAttempts, poseFile, primaryPaths, readAttemptPose, reportPath, validateBrowserLog, writeReports } from "./attempt-log.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";

const missing = reason => ({ status: "missing", reason });

async function compareCase(entry, row, posePath, parity) {
  if (!row) return missing("browser_not_attempted");
  if (row.status === "failed") return missing(row.stage === "snapshot" ? "browser_snapshot_missing" : "browser_failed");
  if (!row.snapshot || row.status !== "completed") return missing("browser_snapshot_missing");
  if (!posePath) return missing("pose_path_missing");
  let bytes;
  try {
    if (!(await fileInfo(posePath))?.isFile()) return missing("pose_missing");
    bytes = await readFile(posePath);
  } catch {
    return missing("pose_unreadable");
  }
  if (digest(bytes) !== row.poseDigest) return missing("pose_changed");
  try {
    const pose = JSON.parse(bytes.toString("utf8"));
    return parity.compareParity(row.snapshot, parity.replayParityCase(entry, pose));
  } catch {
    return missing("pose_invalid");
  }
}

/**
 * Verify inputs, compare selected requests and write a parity report with explicit reasons for
 * missing comparisons.
 */
export async function runParity(values, load, { seal: verifiedSeal, input, log } = {}) {
  const manifestPath = resolve(values.manifest);
  const { manifest, digest: manifestDigest } = input ?? await readManifest(manifestPath, load);
  const seal = verifiedSeal === undefined ? await requireHeldOutSeal(manifest.cases, values, manifestDigest, load) : verifiedSeal;
  const browserLogPath = reportPath(values["browser-log"]);
  const output = reportPath(values["out-report"] ?? browserLogPath.replace(/\.json$/iu, ".parity.json"));
  const destinations = [output, output.replace(/\.json$/iu, ".md")].map(path => path.toLowerCase());
  const inputs = [browserLogPath, browserLogPath.replace(/\.json$/iu, ".md"), manifestPath];
  if (values["verify-lock"]) inputs.push(resolve(values["verify-lock"]));
  if (seal?.digitize) inputs.push(resolve(values["video-root"], "held-out", seal.digitize));
  requireValue(!inputs.some(path => destinations.includes(path.toLowerCase())), "Choose a separate parity report output.");
  await checkOutputs(output);
  const browserLog = log ?? (await readJson(browserLogPath)).value;
  const byKey = new Map(manifest.cases.map(entry => [caseKey(entry), entry]));
  validateBrowserLog(browserLog, manifestDigest, byKey, seal);
  const rows = latestAttempts(browserLog);
  const primary = primaryPaths(manifest.cases);
  const parity = await load("parity");
  const { parsePoseExport } = seal?.final ? await load("readPose") : {};
  const paths = new Map();
  for (const entry of manifest.cases) {
    const path = await poseFile(manifestPath, entry, primary);
    requireValue(!path || !destinations.includes(path.toLowerCase()), "Parity report output conflicts with a pose export.");
    paths.set(caseKey(entry), path);
  }
  const pairs = [];
  for (const key of browserLog.selected) {
    const entry = byKey.get(key);
    const row = rows.get(key);
    const path = paths.get(key);
    const comparison = seal?.final
      ? await readAttemptPose(entry, row, seal, () => path, parsePoseExport).then(result => {
        if (result.failure) return missing(result.failure);
        try {
          return parity.compareParity(row.snapshot, parity.replayParityCase(entry, result.value));
        } catch {
          return missing("pose_invalid");
        }
      })
      : await compareCase(entry, row, path, parity);
    pairs.push({ clipId: entry.clipId, requestedProtocol: entry.requestedProtocol, ...comparison });
  }
  const matching = pairs.filter(pair => pair.status === "match").length;
  const missingPairs = pairs.filter(pair => pair.status === "missing").length;
  const attempted = new Set(browserLog.attempts.filter(row => row.status !== "skipped").map(caseKey)).size;
  const report = { formatVersion: 1, selected: pairs.length, attempted, loggedCases: rows.size, attemptRows: browserLog.attempts.length,
    comparable: pairs.length - missingPairs, matching, missing: missingPairs, pairs };
  const summary = `${matching}/${report.comparable} comparable pairs matched. ${attempted}/${pairs.length} selected cases were attempted. ${missingPairs} missing pairs.`;
  const markdown = [
    "# Browser and replay parity", "", summary, "", "| Clip | Requested protocol | Outcome | Details |",
    "| --- | --- | --- | --- |",
    ...pairs.map(pair => `| ${pair.clipId} | ${pair.requestedProtocol} | ${pair.status} | ${pair.fields?.join(", ") ?? pair.reason ?? "—"} |`), "",
  ].join("\n");
  await mkdir(dirname(output), { recursive: true });
  await writeReports(output, report, markdown);
  console.log(summary);
  return report;
}

async function main() {
  const { values } = parseArgs({ options: {
    "browser-log": { type: "string" }, manifest: { type: "string" }, "out-report": { type: "string" },
    "allow-held-out": { type: "boolean" }, "verify-lock": { type: "string" }, "video-root": { type: "string" },
  } });
  requireValue(values.manifest && values["browser-log"], "Use --manifest <path> and --browser-log <path.json>.");
  await withBenchmarkModules(async load => {
    const report = await runParity(values, load);
    if (report.matching !== report.selected) process.exitCode = 1;
  });
}

if (isMain(import.meta.url)) await runCli(main, "Parity");
