/** Compares Axivley's raw pose geometry with manually marked reference frames. */

import { defaultConfig } from "@/lib/biomechanics/config";
import { angleABC, joints, midpoint, toPixelPoint, trunkAngle, verticalAngle } from "@/lib/biomechanics/geometry";
import type { PixelFrame, Point, Side } from "@/lib/biomechanics/types";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import type { PoseExtractionResult, PoseFrame } from "@/lib/pose/types";
import { type CapturedFrame, type DigitizedClip, type FrameReference, type LandmarkName, landmarkNames, sides } from "./digitize-reference";

const minLength = defaultConfig.minLengthPx;
export const maxAlignmentMs = 50;
export type PoseUnavailable = "pose_path_missing" | "pose_missing" | "pose_unreadable" | "pose_invalid" | "pose_mismatch" |
  "pose_digest_mismatch" | "attempt_missing" | "attempt_failed" | "attempt_skipped" | "attempt_provenance_mismatch";

type LandmarkErrors = { normalized: number; pixels: number; torsoPercent: number | null };
type LandmarkRow = { name: LandmarkName; manualEligible: boolean; errors: LandmarkErrors | null };
type MetricUnit = "degrees" | "percentage_points";
type Metric = { name: string; unit: MetricUnit; measure: (frame: PixelFrame, neutral: PixelFrame) => number | null };
type MetricRow = { name: string; unit: MetricUnit; manual: number | null; pose: number | null; signedError: number | null };

function jointIndex(name: LandmarkName) {
  const [side, joint] = name.split("_") as [Side, keyof typeof joints.left];
  return joints[side][joint];
}

function manualPixels(frame: CapturedFrame, names: LandmarkName[]): PixelFrame {
  const points: (Point | null)[] = Array(33).fill(null);
  for (const name of names) {
    const point = frame.landmarks[name];
    if (point?.status === "clicked") points[jointIndex(name)] = { x: point.xPx, y: point.yPx };
  }
  return points;
}

function posePixels(frame: CapturedFrame, pose?: PoseFrame): PixelFrame {
  return pose?.detected ? pose.landmarks.map(point => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1
    ? toPixelPoint(point, frame.widthPx, frame.heightPx)
    : null) : [];
}

function bilateral(frame: PixelFrame, joint: "shoulder" | "hip" | "ankle") {
  return midpoint(frame[joints.left[joint]], frame[joints.right[joint]]);
}

function torsoLength(frame: PixelFrame, side: Side | null) {
  const shoulder = side ? frame[joints[side].shoulder] : bilateral(frame, "shoulder");
  const hip = side ? frame[joints[side].hip] : bilateral(frame, "hip");
  return shoulder && hip ? Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) : null;
}

/** Compare points in top-left image coordinates, using the manual raster and manual torso length in pixels. */
export function landmarkError(manual: Point, pose: Point, widthPx: number, heightPx: number, torsoPx: number | null): LandmarkErrors {
  const dx = pose.x - manual.x;
  const dy = pose.y - manual.y;
  const pixels = Math.hypot(dx, dy);
  return {
    normalized: Math.hypot(dx / widthPx, dy / heightPx),
    pixels,
    torsoPercent: torsoPx !== null && torsoPx >= minLength ? 100 * pixels / torsoPx : null,
  };
}

/**
 * Measure downward hip displacement as a percentage of the neutral hip-to-ankle span in image
 * pixels.
 */
function hipDrop(frame: PixelFrame, neutral: PixelFrame, side: Side | null) {
  const hip = side ? frame[joints[side].hip] : bilateral(frame, "hip");
  const neutralHip = side ? neutral[joints[side].hip] : bilateral(neutral, "hip");
  const neutralAnkle = side ? neutral[joints[side].ankle] : bilateral(neutral, "ankle");
  if (!hip || !neutralHip || !neutralAnkle) return null;
  const span = neutralAnkle.y - neutralHip.y;
  return span >= minLength ? 100 * (hip.y - neutralHip.y) / span : null;
}

/**
 * Use the neutral hip axis to orient offsets in percent of pelvic width. Positive means medial for
 * knees and anatomical left for hips.
 */
function frontalOffset(frame: PixelFrame, neutral: PixelFrame, kind: Side | "hips") {
  const left = neutral[joints.left.hip], right = neutral[joints.right.hip];
  if (!left || !right) return null;
  const separation = left.x - right.x;
  const width = Math.hypot(separation, left.y - right.y);
  if (Math.abs(separation) < minLength || width < minLength) return null;
  const sign = Math.sign(separation);
  if (kind === "hips") {
    const hip = bilateral(frame, "hip"), ankle = bilateral(frame, "ankle");
    return hip && ankle ? 100 * (hip.x - ankle.x) * sign / width : null;
  }
  const knee = frame[joints[kind].knee], ankle = frame[joints[kind].ankle];
  if (!bilateral(frame, "hip") || !knee || !ankle) return null;
  return 100 * (knee.x - ankle.x) * sign * (kind === "left" ? -1 : 1) / width;
}

function flexion(frame: PixelFrame, side: Side | null) {
  if (!side) return null;
  const { hip, knee, ankle } = joints[side];
  const a = frame[hip], b = frame[knee], c = frame[ankle];
  const angle = a && b && c ? angleABC(a, b, c) : null;
  return angle === null ? null : 180 - angle;
}

function armAngle(frame: PixelFrame, side: Side | null, fromTorso: boolean) {
  if (!side) return null;
  const { shoulder, elbow, hip } = joints[side];
  const a = frame[shoulder], b = frame[elbow], c = frame[hip];
  if (!a || !b) return null;
  return fromTorso ? (c ? angleABC(b, a, c) : null) : verticalAngle(a, b, "down");
}

/**
 * Select projected measurements for the actual view and movement, using the manually labeled side
 * and facing direction.
 */
function metricsFor(clip: DigitizedClip): Metric[] {
  const { actualView, movement, measuredSide, facingDirection } = clip;
  if (actualView !== "side" && actualView !== "front") return [];
  const isSide = actualView === "side";
  const trunk: Metric = { name: "trunkInclination", unit: "degrees",
    measure: frame => measuredSide && facingDirection ? trunkAngle(frame, measuredSide, facingDirection) : null };
  if (movement === "squat") {
    const drop: Metric = { name: "hipDrop", unit: "percentage_points", measure: (frame, neutral) =>
      isSide && !measuredSide ? null : hipDrop(frame, neutral, isSide ? measuredSide : null) };
    return isSide ? [drop, { name: "kneeFlexion", unit: "degrees", measure: frame => flexion(frame, measuredSide) }, trunk] :
      [drop, ...(["left", "right", "hips"] as const).map(kind => ({
        name: kind === "hips" ? "hipDisplacement" : `${kind}KneeOffset`, unit: "percentage_points" as const,
        measure: (frame: PixelFrame, neutral: PixelFrame) => frontalOffset(frame, neutral, kind),
      }))];
  }
  const armMetrics = (isSide ? [measuredSide] : sides).flatMap(side => [
    { name: `${isSide ? "near" : side}ArmElevation`, unit: "degrees" as const, measure: (f: PixelFrame) => armAngle(f, side, false) },
    { name: `${isSide ? "near" : side}ArmTorsoRelativeAngle`, unit: "degrees" as const, measure: (f: PixelFrame) => armAngle(f, side, true) },
  ]);
  return isSide ? [...armMetrics, trunk] : armMetrics;
}

/**
 * Match the nearest pose sample in clip milliseconds. Flag absolute differences above 50 ms and
 * reject incompatible aspect ratios.
 */
function align(frame: FrameReference, pose: PoseExtractionResult | undefined) {
  if (frame.status !== "captured" || !pose) return {};
  if (frame.widthPx / frame.heightPx !== pose.clip.widthPx / pose.clip.heightPx ||
    frame.timestampMs > Math.round(pose.clip.durationS * 1000)) return { mismatch: true };
  const sample = findNearestPoseFrame(pose.frames, frame.timestampMs);
  if (!sample) return {};
  const deltaMs = sample.timestampMs - frame.timestampMs;
  return { sample, alignment: { timestampMs: sample.timestampMs, deltaMs,
    absoluteDeltaMs: Math.abs(deltaMs), over50Ms: Math.abs(deltaMs) > maxAlignmentMs } };
}

function compareMetrics(metrics: Metric[], manual: PixelFrame, pose: PixelFrame, neutral: { manual: PixelFrame; pose: PixelFrame }) {
  return metrics.map(({ name, unit, measure }): MetricRow => {
    const a = measure(manual, neutral.manual), b = measure(pose, neutral.pose);
    return { name, unit, manual: a, pose: b, signedError: a !== null && b !== null ? b - a : null };
  });
}

/** Compare raw landmark geometry at three reference frames, with positive residuals meaning pose minus manual. */
export function scoreDigitizedClip(clip: DigitizedClip, input: PoseExtractionResult | PoseUnavailable) {
  const names = landmarkNames(clip.movement);
  const metrics = metricsFor(clip);
  const pose = typeof input === "string" ? undefined : input;
  const frames = clip.frames.map(frame => {
    const aligned = align(frame, pose);
    return { frame, aligned, manual: frame.status === "captured" ? manualPixels(frame, names) : [],
      pose: frame.status === "captured" ? posePixels(frame, aligned.sample) : [] };
  });
  const neutral = frames[0];
  return { clipId: clip.clipId, movement: clip.movement, actualView: clip.actualView,
    ...(typeof input === "string" ? { poseUnavailable: input } : {}),
    frames: frames.map(({ frame, aligned, manual, pose }) => {
      const torso = clip.actualView === "side" && !clip.measuredSide ? null :
        torsoLength(manual, clip.actualView === "side" ? clip.measuredSide : null);
      const landmarks = names.map((name): LandmarkRow => {
        const a = manual[jointIndex(name)], b = pose[jointIndex(name)];
        return { name, manualEligible: Boolean(a), errors: a && b && frame.status === "captured"
          ? landmarkError(a, b, frame.widthPx, frame.heightPx, torso) : null };
      });
      return { label: frame.label, manualTimestampMs: frame.status === "captured" ? frame.timestampMs : null,
        alignment: aligned.alignment ?? null, landmarks, metrics: compareMetrics(metrics, manual, pose, neutral),
        manualTorsoAvailable: torso !== null && torso >= minLength,
        neutralOver50Ms: neutral.aligned.alignment?.over50Ms ?? false,
        reason: frame.status === "unavailable" ? frame.reason : frame.status === "pending" ? "pending" :
          typeof input === "string" ? input : aligned.mismatch ? "frame_mismatch" :
            !aligned.sample ? "sample_missing" : !aligned.sample.detected ? "pose_undetected" : null };
    }),
  };
}

type ClipScore = ReturnType<typeof scoreDigitizedClip>;
type ErrorGroup = { kind: "landmark" | "geometry"; view: string; name: string; unit: string;
  planned: number; eligible: number; errors: number[]; within: number[] };

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, mean: null, mae: null, medianAbs: null, maxAbs: null };
  const absolute = sorted.map(Math.abs).sort((a, b) => a - b);
  const middle = Math.floor(absolute.length / 2);
  return { n: sorted.length, mean: sorted.reduce((sum, n) => sum + n, 0) / sorted.length,
    mae: absolute.reduce((sum, n) => sum + n, 0) / sorted.length,
    medianAbs: (absolute[middle] + absolute[Math.floor((absolute.length - 1) / 2)]) / 2, maxAbs: absolute.at(-1)! };
}

/**
 * Summarize errors by view and measurement, keeping the subset within 50 ms of the reference
 * separate.
 */
function groupErrors(clips: ClipScore[]) {
  const groups = new Map<string, ErrorGroup>();
  function add(kind: ErrorGroup["kind"], view: string, name: string, unit: string, eligible: boolean, error: number | null, close: boolean) {
    const key = JSON.stringify([kind, view, name, unit]);
    const group = groups.get(key) ?? { kind, view, name, unit, planned: 0, eligible: 0, errors: [], within: [] };
    group.planned += 1;
    group.eligible += Number(eligible);
    if (error !== null) {
      group.errors.push(error);
      if (close) group.within.push(error);
    }
    groups.set(key, group);
  }
  for (const clip of clips) for (const frame of clip.frames) {
    const close = frame.alignment !== null && !frame.alignment.over50Ms;
    for (const row of frame.landmarks) for (const unit of ["normalized", "pixels", "torsoPercent"] as const) {
      const eligible = row.manualEligible && (unit !== "torsoPercent" || frame.manualTorsoAvailable);
      add("landmark", clip.actualView, row.name, unit, eligible, row.errors?.[unit] ?? null, close);
      add("landmark", "all", "all", unit, eligible, row.errors?.[unit] ?? null, close);
    }
    for (const row of frame.metrics) {
      const needsNeutral = /hipDrop|KneeOffset|hipDisplacement/u.test(row.name);
      add("geometry", clip.actualView, row.name, row.unit, row.manual !== null, row.signedError,
        close && (!needsNeutral || !frame.neutralOver50Ms));
    }
  }
  return [...groups.values()].map(({ errors, within, ...group }) => ({ ...group, all: stats(errors), within50Ms: stats(within) }));
}

/** Collect clip scores, alignment counts and grouped error statistics for manual keyframes. */
export function digitizationReport(clips: ClipScore[]) {
  const frames = clips.flatMap(clip => clip.frames);
  return { schemaVersion: "kinema.digitize-report.v1", maxAlignmentMs, plannedClips: clips.length,
    plannedFrames: frames.length, capturedFrames: frames.filter(frame => frame.manualTimestampMs !== null).length,
    alignedFrames: frames.filter(frame => frame.alignment !== null).length,
    over50Ms: frames.filter(frame => frame.alignment?.over50Ms).length, clips, errors: groupErrors(clips) };
}

/** Render the keyframe report with measurement units, alignment subsets and unavailable values. */
export function formatDigitizationMarkdown(report: ReturnType<typeof digitizationReport> &
  { evaluation?: { commit: string; deployment: string; attemptLogSha256: string } }) {
  const value = (n: number | null | undefined) => n == null ? "—" : Number(n.toFixed(4)).toString();
  const rows = report.clips.flatMap(clip => clip.frames.map(frame =>
    `| ${clip.clipId} | ${frame.label} | ${value(frame.manualTimestampMs)} | ${value(frame.alignment?.timestampMs)} | ${value(frame.alignment?.deltaMs)} | ${frame.alignment?.over50Ms ? "Yes" : frame.alignment ? "No" : "—"} | ${frame.reason ?? "—"} |`));
  const unavailableInputs = report.clips.flatMap(clip => clip.poseUnavailable ? [`${clip.clipId} (${clip.poseUnavailable})`] : []);
  const errors = (kind: ErrorGroup["kind"], subset: "all" | "within50Ms") => report.errors.filter(group => group.kind === kind)
    .map(group => {
      const { n, mean, mae, medianAbs, maxAbs } = group[subset];
      return `| ${group.view} | ${group.name} | ${group.unit} | ${group.planned} | ${group.eligible} | ${n} | ${kind === "geometry" ? value(mean) : "—"} | ${value(mae)} | ${value(medianAbs)} | ${value(maxAbs)} |`;
    });
  return [
    "## Manual digitization error", "",
    ...(report.evaluation ? [`Evaluated commit ${report.evaluation.commit}. Production deployment ${report.evaluation.deployment}.`,
      `Attempt-log SHA-256 ${report.evaluation.attemptLogSha256}.`, ""] : []),
    `${report.capturedFrames}/${report.plannedFrames} frames captured across ${report.plannedClips} planned clips. ${report.alignedFrames} aligned, including ${report.over50Ms} more than 50 ms away.`, "",
    ...(unavailableInputs.length ? [`Unavailable pose inputs for ${unavailableInputs.join(", ")}.`, ""] : []),
    "| Clip | Keyframe | Manual (ms) | Pose sample (ms) | Pose − manual (ms) | Over 50 ms | Unavailable reason |",
    "| --- | --- | ---: | ---: | ---: | --- | --- |", ...rows, "",
    "Landmark distances are unsigned. Geometry differences are pose minus manual.", "",
    ...(["all", "within50Ms"] as const).flatMap(subset => (["landmark", "geometry"] as const).flatMap(kind => [
      `### ${kind === "landmark" ? "Landmark distances" : "Geometry differences"}, ${subset === "all" ? "all pairs" : "within 50 ms"}`, "",
      "| View | Landmark or metric | Unit | Planned | Manual eligible | Measured | Mean signed | Mean absolute | Median absolute | Max absolute |",
      "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |", ...errors(kind, subset), "",
    ])),
  ].join("\n");
}
