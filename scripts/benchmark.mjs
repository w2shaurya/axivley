/** Scores Axivley's generated or recorded cases and writes benchmark reports. */

import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { caseKey, latestAttempts, matchesPoseRequest, poseFile, primaryPaths, readAttemptPose, readBrowserLog,
  readPoseInput, requestIdentity } from "./attempt-log.mjs";
import { CliError, isMain, readManifest, requireValue, rootedPath, runCli, withBenchmarkModules } from "./benchmark-files.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";

const privateRoot = resolve("benchmarks/private");

/**
 * Use sealed browser attempts for official scoring. Label optional reuse of primary poses for
 * exploratory cross-view requests.
 */
async function readPrivateBenchmark(values, load) {
  const manifestPath = resolve(values.manifest ?? join(privateRoot, "annotations.v1.json"));
  const { manifest, digest } = await readManifest(manifestPath, load);
  const seal = await requireHeldOutSeal(manifest.cases, values, digest, load, { requireFinal: true });
  requireValue(!seal || !values.counterfactual, "Use --counterfactual only for exploratory replay.");
  requireValue(seal || !values["browser-log"], "Use --browser-log with a final held-out seal.");
  const browserLog = seal ? await readBrowserLog(values["browser-log"], digest, manifest.cases, seal) : null;
  const attempts = browserLog ? latestAttempts(browserLog.log) : null;
  const [{ buildBenchmarkReport, runParsedBenchmarkCase, failedBenchmarkCase }, { parsePoseExport }] =
    await Promise.all([load("run"), load("readPose")]);
  const parity = seal ? await load("parity") : null;
  const primary = primaryPaths(manifest.cases);
  const clips = [];
  for (const [index, entry] of manifest.cases.entries()) {
    const path = () => poseFile(manifestPath, entry, primary);
    const attempt = attempts?.get(caseKey(entry));
    let source = seal ? "browser_attempt" : "request_export";
    let input = seal ? await readAttemptPose(entry, attempt, seal, path, parsePoseExport)
      : await readPoseInput(await path(), parsePoseExport);
    const primaryRequest = primary.get(entry.clipId);
    if (!seal && values.counterfactual && input.failure === "pose_missing" && primaryRequest !== entry.requestedProtocol) {
      const original = { ...entry, requestedProtocol: primaryRequest };
      input = await readPoseInput(await poseFile(manifestPath, original, primary), parsePoseExport);
      if (input.pose && !matchesPoseRequest(input.pose, original)) input = { failure: "pose_mismatch" };
      source = "counterfactual";
    }
    if (input.pose && source === "request_export" && input.pose.clip.movement === requestIdentity(entry.requestedProtocol).movement &&
        !matchesPoseRequest(input.pose, entry)) input = { failure: "pose_mismatch" };
    try {
      const result = input.failure ? failedBenchmarkCase(entry, input.failure) : runParsedBenchmarkCase(entry, input.pose, source);
      const countDisagrees = attempt && result.outcome === "completed" &&
        (result.countEligible !== attempt.snapshot.countEligible || result.completeRepCount !== attempt.snapshot.completeRepCount);
      const unverifiedRefusal = attempt && result.outcome === "completed" && !result.countEligible &&
        parity.compareParity(attempt.snapshot, parity.replayParityCase(entry, input.value)).status !== "match";
      clips.push(countDisagrees || unverifiedRefusal ? failedBenchmarkCase(entry, "attempt_provenance_mismatch") : result);
    } catch (error) {
      if (["The requested movement differs from the pose export.", "A reference repetition ends after the clip."].includes(error.message)) {
        throw new CliError(`Case ${index + 1} could not run. ${error.message}`);
      }
      throw error;
    }
  }
  const report = buildBenchmarkReport(clips);
  return seal ? { ...report, evaluation: { commit: seal.head, deployment: seal.deployment,
    attemptLogSha256: browserLog.attemptLogSha256 } } : report;
}

function validateReportName(stem) {
  requireValue(/^[a-z0-9][a-z0-9_-]{0,63}$/iu.test(stem), "Use letters, digits, underscores, or hyphens for the report name.");
}

/**
 * Create JSON and Markdown reports under the benchmark report directory without overwriting
 * existing files.
 */
export async function saveReports(stem, report, markdown, root = privateRoot) {
  validateReportName(stem);
  try {
    await mkdir(root, { recursive: true });
    const output = await rootedPath(root, "reports");
    await mkdir(output, { recursive: true });
    // Native relative paths ignore case on Windows and preserve it on POSIX.
    if (relative(output, await realpath(output)) !== "") throw new Error("Report directory resolves elsewhere.");
    await writeFile(join(output, `${stem}.json`), `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
    await writeFile(join(output, `${stem}.md`), markdown, { flag: "wx" });
  } catch {
    throw new CliError("Could not create the private reports. Choose a new report name and check the private report directory.");
  }
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: {
      synthetic: { type: "boolean" }, manifest: { type: "string" }, report: { type: "string" },
      "allow-held-out": { type: "boolean" }, "verify-lock": { type: "string" }, "video-root": { type: "string" },
      "browser-log": { type: "string" }, counterfactual: { type: "boolean" },
    } }));
  } catch {
    throw new CliError("Use benchmark -- [--synthetic | --manifest <path>] [--report <stem>].");
  }
  requireValue(!values.synthetic || ![values.manifest, values.counterfactual, values["allow-held-out"], values["verify-lock"],
    values["video-root"], values["browser-log"]].some(Boolean), "Use --synthetic without private input flags.");
  if (values.report !== undefined) validateReportName(values.report);
  await withBenchmarkModules(async load => {
    const report = values.synthetic
      ? (await load("synthetic")).runSyntheticBenchmark()
      : await readPrivateBenchmark(values, load);
    const { formatBenchmarkMarkdown } = await load("report");
    const markdown = formatBenchmarkMarkdown(report);
    process.stdout.write(markdown);
    if (values.report) await saveReports(values.report, report, markdown);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Benchmark");
