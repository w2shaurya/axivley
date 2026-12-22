import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { atomicWrite, digest, fileInfo, fileSha, jsonText, parseJsonBytes, readJson, requireValue, rootedPath } from "./benchmark-files.mjs";

export const caseKey = ({ clipId, requestedProtocol }) => `${clipId}/${requestedProtocol}`;
const stages = new Set(["setup", "video", "navigation", "build", "upload", "decode", "model", "inference", "privacy", "scrape", "snapshot", "download", "export"]);
export const requestIdentity = request => ({
  movement: request.startsWith("squat-") ? "squat" : "arm-raise",
  requestedView: request.endsWith("-side") ? "side" : "front",
});

export function primaryPaths(cases) {
  const primary = new Map();
  for (const entry of cases) {
    if (entry.caseRole === "primary" || (!primary.has(entry.clipId) && entry.caseRole !== "cross-view")) {
      primary.set(entry.clipId, entry.requestedProtocol);
    }
  }
  return primary;
}

export function relativePoseFile(entry, primary) {
  if (entry.posePath === null) return null;
  const relative = entry.posePath.replaceAll("\\", "/");
  const secondary = primary.get(entry.clipId) !== entry.requestedProtocol;
  return secondary ? `${relative.slice(0, -5)}.${entry.requestedProtocol}.json` : relative;
}

export async function poseFile(manifestPath, entry, primary, createParents = false) {
  const path = relativePoseFile(entry, primary);
  return path === null ? null : rootedPath(dirname(resolve(manifestPath)), path, { createParents });
}

export function reportPath(path) {
  requireValue(path && /\.json$/iu.test(path), "Report output must be a .json path.");
  return resolve(path);
}

export async function checkOutputs(path) {
  for (const target of [path, path.replace(/\.json$/iu, ".md")]) {
    const info = await fileInfo(target);
    requireValue(!info || info.isFile(), "A report output must be a regular file.");
  }
}

export async function writeReports(path, report, markdown) {
  await atomicWrite(path, jsonText(report));
  await atomicWrite(path.replace(/\.json$/iu, ".md"), markdown);
}

export function summarizeAttempts(log) {
  const latest = new Map(log.attempts.map(row => [caseKey(row), row]));
  const attempted = log.attempts.filter(row => row.status !== "skipped");
  const completed = [...latest.values()].filter(row => row.status === "completed");
  const failedAttemptsByStage = {};
  for (const row of attempted) {
    if (row.status !== "failed") continue;
    failedAttemptsByStage[row.stage] = (failedAttemptsByStage[row.stage] ?? 0) + 1;
  }
  return {
    selectedCases: log.selected.length,
    selectedClips: new Set(log.selected.map(key => key.split("/")[0])).size,
    attemptedCases: new Set(attempted.map(caseKey)).size,
    attemptedClips: new Set(attempted.map(row => row.clipId)).size,
    completedCases: completed.length,
    completedClips: new Set(completed.map(row => row.clipId)).size,
    failedAttemptsByStage,
    skippedCases: [...latest.values()].filter(row => row.status === "skipped").length,
  };
}

export function browserMarkdown(log) {
  const { selectedCases, selectedClips, attemptedCases, attemptedClips, completedCases, completedClips,
    failedAttemptsByStage, skippedCases } = log.totals;
  const failures = Object.entries(failedAttemptsByStage).map(([stage, count]) => `${stage} ${count}`).join(", ");
  return [
    "# Browser extraction attempts", "",
    `Completed ${completedCases} of ${attemptedCases} attempted requests across ${completedClips} of ${attemptedClips} attempted clips.`,
    `Selected ${selectedCases} requests across ${selectedClips} clips. Skipped ${skippedCases} requests.`, "",
    `Failed attempts by stage: ${failures || "none"}.`, "", "| Clip | Split | Requested protocol | Outcome | Stage | Browser run (ms) |",
    "| --- | --- | --- | --- | --- | ---: |",
    ...log.attempts.map(row => `| ${row.clipId} | ${row.split} | ${row.requestedProtocol} | ${row.status} | ${row.stage ?? "—"} | ${row.elapsedMs ?? "—"} |`),
    "",
  ].join("\n");
}

export function validateBrowserLog(log, manifestDigest, expected, seal) {
  requireValue(log?.formatVersion === (seal?.final ? 2 : 1) && Array.isArray(log.selected) && log.selected.length > 0 &&
    Array.isArray(log.attempts) && log.manifestDigest === manifestDigest, "The browser log does not match this manifest.");
  requireValue(!seal?.final || log.commit === seal.head && log.deployment === seal.deployment && log.sealDigest === seal.digest,
    "The browser log does not match the final seal and deployment.");
  const selected = new Set(log.selected);
  requireValue(selected.size === log.selected.length && log.selected.every(key => expected.has(key)), "Invalid selection in the browser log.");
  for (const entry of log.attempts) {
    const key = caseKey(entry ?? {});
    requireValue(selected.has(key) && expected.get(key).split === entry.split &&
      ["completed", "failed", "skipped"].includes(entry.status) && (!entry.stage || stages.has(entry.stage)) &&
      (entry.status !== "failed" || stages.has(entry.stage)),
    "Invalid attempt in the browser log.");
  }
}

export async function readBrowserLog(path, manifestDigest, cases, seal) {
  let log;
  try {
    const file = reportPath(path);
    requireValue((await fileInfo(file))?.isFile(), "Use a regular browser attempt log.");
    log = (await readJson(file)).value;
  } catch {
    requireValue(false, "Could not read the browser attempt log. Pass --browser-log <path.json>.");
  }
  validateBrowserLog(log, manifestDigest, new Map(cases.map(entry => [caseKey(entry), entry])), seal);
  return log;
}

export const latestAttempts = log => new Map(log.attempts.map(row => [caseKey(row), row]));

export function attemptFailure(entry, row, seal) {
  if (!row) return "attempt_missing";
  if (row.status === "failed") return "attempt_failed";
  if (row.status === "skipped") return "attempt_skipped";
  if (row.status !== "completed" || row.clipId !== entry.clipId || row.requestedProtocol !== entry.requestedProtocol ||
      row.movement !== requestIdentity(entry.requestedProtocol).movement ||
      !row.snapshot || typeof row.snapshot !== "object" || Array.isArray(row.snapshot) ||
      typeof row.poseDigest !== "string" || !fileSha.test(row.poseDigest) || typeof row.build !== "string" || !fileSha.test(row.build) ||
      row.commit !== seal.head || row.deployment !== seal.deployment) return "attempt_provenance_mismatch";
  return null;
}

export function matchesPoseRequest(pose, entry, checkClipId = false) {
  const { movement, requestedView } = requestIdentity(entry.requestedProtocol);
  return pose.clip.movement === movement && pose.clip.requestedView === requestedView &&
    (!checkClipId || /\.(?:mov|mp4)$/iu.test(pose.clip.fileName) && pose.clip.fileName.slice(0, -4) === entry.clipId);
}

export async function readPoseInput(path, parsePoseExport, expectedDigest) {
  if (!path) return { failure: "unextracted" };
  try {
    const info = await fileInfo(path);
    if (!info) return { failure: "pose_missing" };
    if (!info.isFile()) return { failure: "pose_unreadable" };
    const bytes = await readFile(path);
    if (expectedDigest && digest(bytes) !== expectedDigest) return { failure: "pose_digest_mismatch" };
    try {
      const value = parseJsonBytes(bytes);
      return { value, pose: parsePoseExport(value) };
    } catch {
      return { failure: "pose_invalid" };
    }
  } catch (error) {
    return { failure: ["ENOENT", "ENOTDIR"].includes(error.code) ? "pose_missing" : "pose_unreadable" };
  }
}

export async function readAttemptPose(entry, row, seal, path, parsePoseExport) {
  const failure = attemptFailure(entry, row, seal);
  if (failure) return { failure };
  const input = await readPoseInput(await path(), parsePoseExport, row.poseDigest);
  return input.pose && !matchesPoseRequest(input.pose, entry, true) ? { failure: "pose_mismatch" } : input;
}
