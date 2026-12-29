/**
 * Tracks Axivley's browser extraction attempts, report paths and pose provenance for offline
 * scoring.
 */

import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { atomicWrite, digest, fileInfo, fileSha, jsonText, parseJsonBytes, readJson, requireValue, rootedPath } from "./benchmark-files.mjs";

/** Identify a browser request by clip and protocol across retries. */
export const caseKey = ({ clipId, requestedProtocol }) => `${clipId}/${requestedProtocol}`;
const stages = new Set(["setup", "video", "navigation", "build", "upload", "decode", "model", "inference", "privacy", "scrape", "snapshot", "download", "export"]);
/** Derive the movement and camera view from a validated protocol key. */
export const requestIdentity = request => ({
  movement: request.startsWith("squat-") ? "squat" : "arm-raise",
  requestedView: request.endsWith("-side") ? "side" : "front",
});

/** Choose each clip's primary request, falling back to the first non-cross-view case. */
export function primaryPaths(cases) {
  const primary = new Map();
  for (const entry of cases) {
    if (entry.caseRole === "primary" || (!primary.has(entry.clipId) && entry.caseRole !== "cross-view")) {
      primary.set(entry.clipId, entry.requestedProtocol);
    }
  }
  return primary;
}

/** Keep the primary pose path and add a protocol suffix for secondary requests. Preserve null paths. */
export function relativePoseFile(entry, primary) {
  if (entry.posePath === null) return null;
  const relative = entry.posePath.replaceAll("\\", "/");
  const secondary = primary.get(entry.clipId) !== entry.requestedProtocol;
  return secondary ? `${relative.slice(0, -5)}.${entry.requestedProtocol}.json` : relative;
}

/**
 * Resolve the request's pose export beneath the manifest directory, optionally creating parent
 * directories.
 */
export async function poseFile(manifestPath, entry, primary, createParents = false) {
  const path = relativePoseFile(entry, primary);
  return path === null ? null : rootedPath(dirname(resolve(manifestPath)), path, { createParents });
}

/** Require a JSON report path and resolve it against the working directory. */
export function reportPath(path) {
  requireValue(path && /\.json$/iu.test(path), "Report output must be a .json path.");
  return resolve(path);
}

/** Reject existing report destinations that are not regular files. */
export async function checkOutputs(path) {
  for (const target of [path, path.replace(/\.json$/iu, ".md")]) {
    const info = await fileInfo(target);
    requireValue(!info || info.isFile(), "A report output must be a regular file.");
  }
}

/** Replace the JSON and Markdown reports atomically per file. */
export async function writeReports(path, report, markdown) {
  await atomicWrite(path, jsonText(report));
  await atomicWrite(path.replace(/\.json$/iu, ".md"), markdown);
}

/**
 * Count distinct clips and requests, using the latest status for completion and every failed
 * attempt for stage totals.
 */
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

/** Render attempt totals and optional decoder diagnostics for the browser report. */
export function browserMarkdown(log) {
  const { selectedCases, selectedClips, attemptedCases, attemptedClips, completedCases, completedClips,
    failedAttemptsByStage, skippedCases } = log.totals;
  const failures = Object.entries(failedAttemptsByStage).map(([stage, count]) => `${stage} ${count}`).join(", ");
  const decoderRows = log.attempts.filter(row => row.decoderDiagnostics).map(row => {
    const { samples, repeatedPresentedFrameCount, missingPresentationTimestampCount } = row.decoderDiagnostics;
    return `| ${row.clipId} | ${row.requestedProtocol} | ${samples.length} | ${repeatedPresentedFrameCount} | ${missingPresentationTimestampCount} |`;
  });
  return [
    "# Browser extraction attempts", "",
    `Completed ${completedCases} of ${attemptedCases} attempted requests across ${completedClips} of ${attemptedClips} attempted clips.`,
    `Selected ${selectedCases} requests across ${selectedClips} clips. Skipped ${skippedCases} requests.`, "",
    `Failed attempts by stage: ${failures || "none"}.`, "", "| Clip | Split | Requested protocol | Outcome | Stage | Browser run (ms) |",
    "| --- | --- | --- | --- | --- | ---: |",
    ...log.attempts.map(row => `| ${row.clipId} | ${row.split} | ${row.requestedProtocol} | ${row.status} | ${row.stage ?? "—"} | ${row.elapsedMs ?? "—"} |`),
    "",
    ...(decoderRows.length ? [
      "## Decoder diagnostics", "",
      "| Clip | Requested protocol | Samples | Repeated presentations | Missing timestamps |",
      "| --- | --- | ---: | ---: | ---: |", ...decoderRows, "",
    ] : []),
  ].join("\n");
}

/** Check log version, selection, manifest identity and attempt records against the requested run. */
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

/** Validate the log and return the SHA-256 digest of the original bytes for provenance. */
export async function readBrowserLog(path, manifestDigest, cases, seal) {
  let bytes, value;
  try {
    const file = reportPath(path);
    requireValue((await fileInfo(file))?.isFile(), "Use a regular browser attempt log.");
    ({ bytes, value } = await readJson(file));
  } catch {
    requireValue(false, "Could not read the browser attempt log. Pass --browser-log <path.json>.");
  }
  validateBrowserLog(value, manifestDigest, new Map(cases.map(entry => [caseKey(entry), entry])), seal);
  return { log: value, attemptLogSha256: digest(bytes) };
}

/** Keep the last log row for each clip and protocol. */
export const latestAttempts = log => new Map(log.attempts.map(row => [caseKey(row), row]));

function validMovementSnapshot(snapshot) {
  const { movementQuality, analysisStatus, analysisReasons, measuredSide, facingDirection, trackingSource } = snapshot;
  const classes = ["usable", "caution", "unusable"];
  return ["left", "right", "none"].includes(measuredSide) && ["left", "right", "unknown"].includes(facingDirection) &&
    ["left", "right", "bilateral", "none"].includes(trackingSource) &&
    ["assessed", "partial", "unable_to_assess"].includes(analysisStatus) && Array.isArray(analysisReasons) &&
    classes.includes(movementQuality?.trackingQualityClass) && classes.includes(movementQuality?.reliabilityStatus) &&
    ["squat-side", "squat-front", "squat-count-only", "arm-raise", "unresolved"].includes(movementQuality?.scope?.kind) &&
    Array.isArray(movementQuality.reasons) && Array.isArray(movementQuality.messages);
}

function validEvent(event) {
  return Number.isSafeInteger(event?.repIndex) && event.repIndex > 0 &&
    Number.isSafeInteger(event.timestampMs) && event.timestampMs >= 0;
}

function validPosition(event) {
  const change = event?.change;
  return validEvent(event) && Number.isFinite(event.offsetPct) &&
    (change?.status === "available" ? Number.isFinite(change.changePp)
      : change?.status === "unavailable" && change.changePp === null &&
        ["missing_reference", "missing_sample", "timestamp_mismatch", "not_recorded"].includes(change.reason));
}

function validPositionReview(row, completeRepCount, hip) {
  const standing = row?.standing;
  const validStanding = standing?.status === "available" ? Number.isFinite(standing.alignmentPct)
    : standing?.status === "unavailable" && standing.alignmentPct === null &&
      ["insufficient_reference", "not_recorded"].includes(standing.reason);
  if (!validStanding || row.thresholdPct !== 10 || row.completedReps !== completeRepCount ||
      !Array.isArray(row.events) || !row.events.every(validPosition) ||
      row.eligibleReps !== row.events.length || row.eligibleReps > completeRepCount) return false;
  if (!row.eligibleReps) return row.status === "unavailable" && row.crossingReps === null &&
    row.medianOffsetPct === null && row.peak === null && row.trigger === null;
  const crossings = row.events.filter(event => (hip ? Math.abs(event.offsetPct) : event.offsetPct) > row.thresholdPct);
  return row.status === "available" && row.crossingReps === crossings.length && Number.isFinite(row.medianOffsetPct) &&
    validPosition(row.peak) && (crossings.length ? validPosition(row.trigger) : row.trigger === null);
}

function validFrontReview(snapshot) {
  const { frontSquat, viewCheck, completeRepCount, assessmentStatus, observations } = snapshot;
  if (!Array.isArray(observations) || !observations.every(item =>
    typeof item?.detail === "string" && item.detail.trim() && typeof item.cue === "string" && item.cue.trim())) return false;
  const required = viewCheck?.effectiveProtocol === "squat-front" && completeRepCount > 0 &&
    assessmentStatus !== "capture_guidance_only";
  if (!required) return frontSquat === null;
  const hip = frontSquat?.hip;
  const validExcursion = event => validEvent(event) && Number.isFinite(event.changePp);
  return validPositionReview(frontSquat?.knees?.left, completeRepCount, false) &&
    validPositionReview(frontSquat?.knees?.right, completeRepCount, false) &&
    validPositionReview(hip, completeRepCount, true) && Array.isArray(hip.excursions) &&
    hip.excursions.every(validExcursion) && (hip.excursions.length ? validExcursion(hip.maxExcursion) : hip.maxExcursion === null);
}

/** Check the fields needed to compare a completed browser review, including count eligibility. */
function completedSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  const { configVersion, rulesVersion, quality, viewCheck, assessmentStatus, countEligible, completeRepCount,
    partialRepCount, reps, summaryMetrics, observations } = snapshot;
  if ((configVersion === "8.6" || rulesVersion === "8.6") && (!validMovementSnapshot(snapshot) || !validFrontReview(snapshot))) return false;
  return typeof configVersion === "string" && Boolean(configVersion) && typeof rulesVersion === "string" && Boolean(rulesVersion) &&
    ["usable", "caution", "unusable"].includes(quality?.qualityStatus) &&
    ["matched", "adapted", "conflict", "uncertain"].includes(viewCheck?.status) &&
    ["assessed", "limited", "capture_guidance_only"].includes(assessmentStatus) &&
    typeof countEligible === "boolean" && (countEligible ? Number.isSafeInteger(completeRepCount) && completeRepCount >= 0 : completeRepCount === null) &&
    Number.isSafeInteger(partialRepCount) && partialRepCount >= 0 &&
    Array.isArray(reps) && Array.isArray(summaryMetrics) && Array.isArray(observations);
}

function matchesSourceSeal(row, seal) {
  // Older logs used only the source directory. New logs also bind the exact video bytes.
  if (row.sourceFileName === undefined && row.sourceVideoSha256 === undefined) return true;
  return ["raw", "mp4"].includes(row.source) && typeof row.sourceFileName === "string" &&
    /\.(mov|mp4)$/iu.test(row.sourceFileName) && row.sourceFileName.slice(0, -4) === row.clipId &&
    typeof row.sourceVideoSha256 === "string" && fileSha.test(row.sourceVideoSha256) &&
    seal.entries.get(`${row.source}/${row.sourceFileName}`) === row.sourceVideoSha256;
}

/**
 * Return a failure reason for missing, unsuccessful or unverified attempts. Require matching
 * request, snapshot and sealed provenance.
 */
export function attemptFailure(entry, row, seal) {
  if (!row) return "attempt_missing";
  if (row.status === "failed") return "attempt_failed";
  if (row.status === "skipped") return "attempt_skipped";
  if (row.status !== "completed" || row.stage || row.clipId !== entry.clipId || row.requestedProtocol !== entry.requestedProtocol ||
      row.movement !== requestIdentity(entry.requestedProtocol).movement ||
      !completedSnapshot(row.snapshot) || !matchesSourceSeal(row, seal) ||
      typeof row.poseDigest !== "string" || !fileSha.test(row.poseDigest) || typeof row.build !== "string" || !fileSha.test(row.build) ||
      row.commit !== seal.head || row.deployment !== seal.deployment) return "attempt_provenance_mismatch";
  return null;
}

/** Check movement and camera view, optionally requiring the video basename to match the clip ID. */
export function matchesPoseRequest(pose, entry, checkClipId = false) {
  const { movement, requestedView } = requestIdentity(entry.requestedProtocol);
  return pose.clip.movement === movement && pose.clip.requestedView === requestedView &&
    (!checkClipId || /\.(?:mov|mp4)$/iu.test(pose.clip.fileName) && pose.clip.fileName.slice(0, -4) === entry.clipId);
}

/**
 * Read a regular pose file, verify its optional digest and parse the export. Return a failure code
 * for missing or invalid data.
 */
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

/**
 * Verify the attempt before opening its pose file. Match the digest, protocol and recorded source
 * name.
 */
export async function readAttemptPose(entry, row, seal, path, parsePoseExport) {
  const failure = attemptFailure(entry, row, seal);
  if (failure) return { failure };
  const input = await readPoseInput(await path(), parsePoseExport, row.poseDigest);
  return input.pose && (!matchesPoseRequest(input.pose, entry, true) ||
    (row.sourceFileName !== undefined && row.sourceFileName !== input.pose.clip.fileName)) ? { failure: "pose_mismatch" } : input;
}
