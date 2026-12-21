import { dirname, resolve } from "node:path";
import { atomicWrite, fileInfo, jsonText, requireValue, rootedPath } from "./benchmark-files.mjs";

export const caseKey = ({ clipId, requestedProtocol }) => `${clipId}/${requestedProtocol}`;
export const splits = ["development", "tuning", "held-out"];
const stages = new Set(["setup", "video", "navigation", "upload", "decode", "model", "inference", "privacy", "scrape", "snapshot", "download", "export"]);

export function primaryPaths(cases) {
  const primary = new Map();
  for (const entry of cases) {
    if (entry.caseRole === "primary" || (!primary.has(entry.clipId) && entry.caseRole !== "cross-view")) {
      primary.set(entry.clipId, entry.requestedProtocol);
    }
  }
  return primary;
}

export async function poseFile(manifestPath, entry, primary, createParents = false) {
  if (entry.posePath === null) return null;
  const relative = entry.posePath.replaceAll("\\", "/");
  const secondary = primary.get(entry.clipId) !== entry.requestedProtocol;
  const path = secondary ? `${relative.slice(0, -5)}.${entry.requestedProtocol}.json` : relative;
  return rootedPath(dirname(resolve(manifestPath)), path, { createParents });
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

export function validateBrowserLog(log, manifestDigest, expected) {
  requireValue(log?.formatVersion === 1 && Array.isArray(log.selected) && log.selected.length > 0 &&
    Array.isArray(log.attempts) && log.manifestDigest === manifestDigest, "The browser log does not match this manifest.");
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
