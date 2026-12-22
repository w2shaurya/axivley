import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { caseKey, latestAttempts, matchesPoseRequest, poseFile, primaryPaths, readAttemptPose, readBrowserLog,
  readPoseInput, requestIdentity } from "./attempt-log.mjs";
import { CliError, readManifest, requireValue, runCli, withBenchmarkModules } from "./benchmark-files.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";

const privateRoot = resolve("benchmarks/private");

async function readPrivateBenchmark(values, load) {
  const manifestPath = resolve(values.manifest ?? join(privateRoot, "annotations.v1.json"));
  const { manifest, digest } = await readManifest(manifestPath, load);
  const seal = await requireHeldOutSeal(manifest.cases, values, digest, load, { requireFinal: true });
  requireValue(!seal || !values.counterfactual, "Use --counterfactual only for exploratory replay.");
  const attempts = seal ? latestAttempts(await readBrowserLog(values["browser-log"], digest, manifest.cases, seal)) : null;
  const [{ buildBenchmarkReport, runParsedBenchmarkCase, failedBenchmarkCase }, { parsePoseExport }] =
    await Promise.all([load("run"), load("readPose")]);
  const primary = primaryPaths(manifest.cases);
  const clips = [];
  for (const [index, entry] of manifest.cases.entries()) {
    const path = () => poseFile(manifestPath, entry, primary);
    let source = seal ? "browser_attempt" : "request_export";
    let input = seal ? await readAttemptPose(entry, attempts.get(caseKey(entry)), seal, path, parsePoseExport)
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
      clips.push(input.failure ? failedBenchmarkCase(entry, input.failure) : runParsedBenchmarkCase(entry, input.pose, source));
    } catch (error) {
      if (["The requested movement differs from the pose export.", "A reference repetition ends after the clip."].includes(error.message)) {
        throw new CliError(`Case ${index + 1} could not run. ${error.message}`);
      }
      throw error;
    }
  }
  const report = buildBenchmarkReport(clips);
  return seal ? { ...report, evaluation: { commit: seal.head, deployment: seal.deployment } } : report;
}

async function saveReports(stem, report, markdown) {
  const output = join(privateRoot, "reports");
  try {
    await mkdir(output, { recursive: true });
    if (await realpath(output) !== output) throw new Error("Report directory resolves elsewhere.");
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
  if (values.report !== undefined && !/^[a-z0-9][a-z0-9_-]{0,63}$/iu.test(values.report)) {
    throw new CliError("Use letters, digits, underscores, or hyphens for the report name.");
  }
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

await runCli(main, "Benchmark");
