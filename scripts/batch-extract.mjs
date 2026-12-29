/** Runs Axivley's browser extraction across annotation requests and records resumable results. */

import { mkdir, readdir } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { browserAttempt } from "./batch-browser.mjs";
import { findBrowser, productionOrigin, withBrowser } from "./browser-cdp.mjs";
import { atomicWrite, CliError, deploymentCommit, digest, fileDigest, fileInfo, isMain, parseJsonBytes, readJson, readManifest, requireValue, rootedPath,
  runCli, splitDir, videoExtension, withBenchmarkModules } from "./benchmark-files.mjs";
import { attemptFailure, browserMarkdown, caseKey, checkOutputs, latestAttempts, matchesPoseRequest, poseFile, primaryPaths, reportPath, requestIdentity,
  summarizeAttempts, validateBrowserLog, writeReports } from "./attempt-log.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";
import { runParity } from "./parity.mjs";

async function matchingVideo(root, split, clipId, source) {
  const directory = `${split}/${source}`;
  const names = await readdir(await rootedPath(root, directory)).catch(error => {
    if (source === "mp4" && error.code === "ENOENT") return [];
    throw error;
  });
  const matches = names.filter(name => {
    const extension = videoExtension(name);
    return name.slice(0, -4) === clipId && (source === "mp4" ? extension === "mp4" : extension);
  });
  if (source === "mp4" && matches.length === 0) return null;
  requireValue(matches.length === 1, `Expected one matching ${source} video.`);
  const [sourceFileName] = matches;
  const path = await rootedPath(root, `${directory}/${sourceFileName}`);
  requireValue((await fileInfo(path))?.isFile(), "The selected video is not a regular file.");
  return { path, source, sourceFileName };
}

/**
 * Choose a preferred MP4 when present or the raw clip otherwise. Verify held-out source bytes
 * against the seal.
 */
export async function findVideo(root, entry, preferMp4, seal) {
  const split = splitDir(entry.split);
  const alternate = preferMp4 ? await matchingVideo(root, split, entry.clipId, "mp4") : null;
  const { path, ...identity } = alternate ?? await matchingVideo(root, split, entry.clipId, "raw");
  const sourceVideoSha256 = await fileDigest(path);
  if (entry.split === "held-out") {
    const sealedPath = relative(join(root, "held-out"), path).replaceAll("\\", "/");
    const sealedDigest = seal?.entries.get(sealedPath);
    requireValue(sealedDigest, "The held-out video is absent from the seal.");
    requireValue(sealedDigest === sourceVideoSha256, "The held-out video differs from its seal.");
  }
  return { path, identity: { ...identity, sourceVideoSha256 } };
}

/** Check report and pose destinations for collisions before planning new or resumed requests. */
async function planJobs(values, input, output, selected, seal, load) {
  const { manifest, digest: manifestDigest } = input;
  const primary = primaryPaths(manifest.cases);
  const outputs = new Set();
  const manifestPath = resolve(values.manifest);
  const reportFiles = [output, output.replace(/\.json$/iu, ".md"), manifestPath];
  if (values["verify-lock"]) reportFiles.push(resolve(values["verify-lock"]));
  if (seal?.digitize) reportFiles.push(resolve(values["video-root"], "held-out", seal.digitize));
  if (values.parity) reportFiles.push(output.replace(/\.json$/iu, ".parity.json"), output.replace(/\.json$/iu, ".parity.md"));
  requireValue(new Set(reportFiles.map(path => path.toLowerCase())).size === reportFiles.length,
    "The manifest and report outputs must have distinct paths.");
  for (const entry of manifest.cases) {
    const path = await poseFile(manifestPath, entry, primary);
    if (path === null) continue;
    const key = path.toLowerCase();
    requireValue(!outputs.has(key) && !reportFiles.some(file => file.toLowerCase() === key),
      "A pose export path conflicts with another case or a report.");
    outputs.add(key);
  }
  const byKey = new Map(manifest.cases.map(entry => [caseKey(entry), entry]));
  const selection = selected.map(caseKey);
  const preferMp4 = Boolean(values["prefer-mp4"]);
  const final = seal?.final;
  let log = { formatVersion: final ? 2 : 1, manifestDigest,
    ...(final ? { commit: seal.head, deployment: seal.deployment, sealDigest: seal.digest } : {}),
    deviceClass: "desktop", assetMode: "fresh browser context per request",
    preferMp4, selected: selection, attempts: [] };
  if (await fileInfo(output)) {
    requireValue(values["skip-existing"], "Attempt log already exists. Use --skip-existing or choose a new log.");
    log = (await readJson(output)).value;
    validateBrowserLog(log, manifestDigest, byKey, seal);
    requireValue(JSON.stringify(log.selected) === JSON.stringify(selection) && preferMp4 === log.preferMp4,
      "Resume with the same split selection and clip preference.");
  }
  const previous = latestAttempts(log);
  const { parsePoseExport } = await load("readPose");
  const { protocolHref } = await load("/src/lib/pose/protocols.ts");
  const jobs = [];
  for (const entry of selected) {
    const pose = await poseFile(manifestPath, entry, primary);
    const info = pose && await fileInfo(pose);
    const row = previous.get(caseKey(entry));
    const reusable = final ? !attemptFailure(entry, row, seal) : row?.status === "completed" && row.snapshot;
    if (info && values["skip-existing"] && reusable && (!values["decoder-diagnostics"] || row.decoderDiagnostics) && info.isFile() &&
      row.poseDigest === await fileDigest(pose)) continue;
    const status = !pose || info && !info.isFile() ? "failed" :
      !final && info && values["skip-existing"] && !row?.poseDigest ? "skipped" : null;
    jobs.push({ entry, status, protocolUrl: protocolHref(entry.requestedProtocol), publish: async (bytes, sourceFileName) => {
      const poseData = parsePoseExport(parseJsonBytes(bytes));
      requireValue(matchesPoseRequest(poseData, entry, true) && poseData.clip.fileName === sourceFileName,
        "Downloaded pose identity did not match the browser request and source file.");
      const destination = await poseFile(manifestPath, entry, primary, true);
      await atomicWrite(destination, bytes);
      return digest(bytes);
    } });
  }
  return { log, jobs };
}

/** Record each browser outcome and run optional parity checks against the completed log. */
async function execute(values, selected, input, output, seal, load) {
  const { log, jobs } = await planJobs(values, input, output, selected, seal, load);
  const root = resolve(values["video-root"]);
  await mkdir(dirname(output), { recursive: true });
  const checkpoint = () => {
    log.totals = summarizeAttempts(log);
    return writeReports(output, log, browserMarkdown(log));
  };
  const append = async ({ entry }, row) => {
    log.attempts.push({ clipId: entry.clipId, requestedProtocol: entry.requestedProtocol,
      split: entry.split, caseRole: entry.caseRole, ...row,
      ...(seal?.final ? { movement: requestIdentity(entry.requestedProtocol).movement,
        commit: deploymentCommit(row.deployment) || undefined } : {}) });
    await checkpoint();
  };
  const ready = [];
  for (const job of jobs) {
    if (job.status) {
      await append(job, { status: job.status, stage: "export", elapsedMs: 0 });
      continue;
    }
    try {
      job.video = await findVideo(root, job.entry, log.preferMp4, seal);
      ready.push(job);
    } catch (error) {
      await append(job, { status: "failed", stage: "video", elapsedMs: 0,
        error: error instanceof CliError ? error.message : "Unable to locate a regular video file." });
    }
  }
  if (ready.length) {
    let index = 0;
    try {
      const origin = await productionOrigin(values["base-url"]);
      await withBrowser(await findBrowser(values.browser), async devtools => {
        const { product } = await devtools.send("Browser.getVersion");
        for (; index < ready.length; index++) {
          const job = ready[index];
          const { path, identity } = job.video;
          const outcome = await browserAttempt(devtools, origin, job.protocolUrl, job.entry.requestedProtocol, path,
            bytes => job.publish(bytes, identity.sourceFileName), seal?.deployment, values["decoder-diagnostics"]);
          const error = outcome.stage === "download" && outcome.downloadFailures?.length
            ? `${stageError.download} Attempts: ${outcome.downloadFailures.join(", ")}.`
            : outcome.stage ? stageError[outcome.stage] : undefined;
          await append(job, { ...outcome, ...identity, browser: product, error });
        }
      }, { args: ["--headless=new"] });
    } catch {
      for (; index < ready.length; index++) await append(ready[index], { ...ready[index].video.identity, status: "failed", stage: "setup",
        error: "Could not use the local production server or Chromium.", elapsedMs: 0 });
      throw new CliError("Browser setup or cleanup failed. Check that the local production server and installed Chromium are available.");
    }
  }
  await checkpoint();
  const final = new Map(log.attempts.map(entry => [caseKey(entry), entry]));
  console.log(`${log.totals.completedCases}/${selected.length} selected browser cases completed. ${log.attempts.length} logged attempt rows.`);
  if (selected.some(entry => final.get(caseKey(entry))?.status === "failed")) process.exitCode = 1;
  if (values.parity) {
    const report = await runParity({ ...values, "browser-log": output }, load, { seal, input, log });
    if (report.matching !== report.selected) process.exitCode = 1;
  }
}

const stageError = {
  setup: "Could not create an isolated browser session.", navigation: "The requested protocol did not load.",
  build: "The browser loaded a different production deployment.",
  upload: "The local clip could not be selected.", decode: "Chromium could not decode a usable video.",
  model: "The local pose model did not start.", inference: "Pose extraction failed or timed out.",
  privacy: "The browser attempted a blocked request or app storage write.", scrape: "Browser result sections were unavailable.",
  snapshot: "The exact browser result snapshot was unavailable.", download: "The pose download did not complete.",
  export: "The downloaded pose could not be validated or published.",
};

async function main() {
  const { values } = parseArgs({ options: {
    manifest: { type: "string" }, "video-root": { type: "string" }, "out-log": { type: "string" },
    "base-url": { type: "string", default: "http://127.0.0.1:3000" }, browser: { type: "string" },
    splits: { type: "string", default: "development,tuning" }, "prefer-mp4": { type: "boolean" },
    "skip-existing": { type: "boolean" }, "allow-held-out": { type: "boolean" }, "verify-lock": { type: "string" },
    parity: { type: "boolean" }, "decoder-diagnostics": { type: "boolean" },
  } });
  requireValue(values.manifest && values["video-root"] && values["out-log"], "Use --manifest, --video-root, and --out-log.");
  await withBenchmarkModules(async load => {
    const { normalizeBenchmarkSplit } = await load("manifest");
    const selection = values.splits.split(",").map(normalizeBenchmarkSplit);
    requireValue(selection.every(Boolean) && new Set(selection).size === selection.length, "Invalid --splits list.");
    if (selection.includes("held-out")) requireValue(values["allow-held-out"] && values["verify-lock"],
      "Held-out selection requires --allow-held-out and --verify-lock.");
    const input = await readManifest(resolve(values.manifest), load);
    const { manifest, digest: manifestDigest } = input;
    const seal = await requireHeldOutSeal(manifest.cases, values, manifestDigest, load);
    requireValue(!seal || !values["decoder-diagnostics"], "Use --decoder-diagnostics only for development or tuning.");
    requireValue(manifest.cases.every(entry => entry.split), "Give each case a split.");
    const selected = manifest.cases.filter(entry => selection.includes(entry.split));
    requireValue(selected.length, "No cases match --splits.");
    const output = reportPath(values["out-log"]);
    await checkOutputs(output);
    await execute(values, selected, input, output, seal, load);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Batch extraction");
