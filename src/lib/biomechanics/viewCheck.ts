/** Checks Axivley's requested camera view and selects a supported side and facing direction. */

import type { PoseFrame, PoseProtocol } from "@/lib/pose/types";
import { isInFrame } from "@/lib/pose/image-support";
import { protocolKeyFor } from "@/lib/pose/protocols";
import type { BiomechanicsConfig } from "./config";
import { joints, midpoint, verticalAngle } from "./geometry";
import { quantile } from "./signal";
import type { Facing, MeasuredSide, PixelFrame, Point, Side, ViewCheck, ViewUncertainty } from "./types";

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Scale shoulder and hip spans by torso height in pixels. Anatomical order and face landmarks help
 * distinguish front from back.
 */
function torsoRatios(frame: PixelFrame, minLength: number) {
  const l = joints.left, r = joints.right;
  const a = frame[l.shoulder], b = frame[r.shoulder], c = frame[l.hip], d = frame[r.hip];
  const shoulders = midpoint(a, b), hips = midpoint(c, d);
  if (!a || !b || !c || !d || !shoulders || !hips) return null;
  const height = distance(shoulders, hips);
  if (height < minLength) return null;
  const nose = frame[0], leftEar = frame[l.ear], rightEar = frame[r.ear];
  const noseOutsideShoulders = !!nose && (nose.x < Math.min(a.x, b.x) || nose.x > Math.max(a.x, b.x));
  const frontFacing = a.x > b.x && c.x > d.x && !!nose && !noseOutsideShoulders &&
    (!leftEar || !rightEar || leftEar.x > rightEar.x);
  return { shoulder: distance(a, b) / height, hip: distance(c, d) / height, frontFacing, noseOutsideShoulders };
}

function classify(shoulder: number, hip: number, config: BiomechanicsConfig): "front" | "side" | "uncertain" {
  if (shoulder >= config.frontShoulderMin && hip >= config.frontHipMin) return "front";
  if (shoulder <= config.sideShoulderMax && hip <= config.sideHipMax) return "side";
  return "uncertain";
}

type TorsoRatios = NonNullable<ReturnType<typeof torsoRatios>>;

function viewVotes(ratios: TorsoRatios[], config: BiomechanicsConfig) {
  const shoulderRatio = quantile(ratios.map(r => r.shoulder));
  const hipRatio = quantile(ratios.map(r => r.hip));
  const candidate = shoulderRatio === null || hipRatio === null ? "uncertain" as const : classify(shoulderRatio, hipRatio, config);
  const agrees = ratios.filter(r => classify(r.shoulder, r.hip, config) === candidate);
  return {
    candidate, shoulderRatio, hipRatio,
    viewAgreement: candidate === "uncertain" ? 0 : agrees.length / ratios.length,
    frontAgreement: candidate === "front" ? agrees.filter(r => r.frontFacing).length / ratios.length : 0,
  };
}

function armPosition(frame: PixelFrame, config: BiomechanicsConfig): "down" | "elevated" | "unknown" {
  const angles = [joints.left, joints.right].map(({ shoulder, elbow }) => {
    const a = frame[shoulder], b = frame[elbow];
    return a && b ? verticalAngle(a, b, "down", config.minLengthPx) : null;
  });
  if (angles.some(angle => angle !== null && angle > config.armDeg.returnBand)) return "elevated";
  return angles.includes(null) ? "unknown" : "down";
}

function sustainedRun(samples: readonly boolean[], times: readonly number[], minMs: number, maxGapMs: number) {
  let start = 0;
  for (let i = 0; i < samples.length; i++) {
    if (!samples[i]) continue;
    if (!samples[i - 1] || times[i] - times[i - 1] > maxGapMs) start = i;
    if (times[i] - times[start] >= minMs) return true;
  }
  return false;
}

/**
 * Require two supported arms-down intervals separated by elevation. Missing frames alone cannot
 * establish a new rest.
 */
function hasTwoRests(positions: ReturnType<typeof armPosition>[], times: readonly number[], config: BiomechanicsConfig) {
  let start = 0, rests = 0, counted = false;
  for (let i = 0; i < positions.length; i++) {
    // Missing samples break the supported run. Only elevation ends the rest.
    if (positions[i] === "elevated") counted = false;
    if (positions[i] !== "down" || counted) continue;
    if (positions[i - 1] !== "down" || times[i] - times[i - 1] > config.maxGapMs) start = i;
    if (times[i] - times[start] < config.baselineMs / 2) continue;
    counted = true;
    if (++rests === 2) return true;
  }
  return false;
}

/**
 * Use supported resting frames to confirm a front arm raise only when the clip lacks a sustained
 * turn.
 */
function armsDownVotes(frames: PixelFrame[], times: readonly number[], ratios: (TorsoRatios | null)[], config: BiomechanicsConfig) {
  const turned = ratios.map(r => {
    if (!r) return false;
    const view = classify(r.shoulder, r.hip, config);
    return view === "side" || (view === "uncertain" && r.noseOutsideShoulders);
  });
  if (sustainedRun(turned, times, config.baselineMs, config.maxGapMs)) return null;
  const positions = frames.map((frame, i) => {
    const position = armPosition(frame, config);
    return position === "down" && !ratios[i] ? "unknown" : position;
  });
  if (!hasTwoRests(positions, times, config)) return null;
  const votes = viewVotes(ratios.filter((r, i): r is TorsoRatios => r !== null && positions[i] === "down"), config);
  return votes.candidate === "front" && votes.viewAgreement >= config.minViewAgreement &&
    votes.frontAgreement >= config.minViewAgreement ? votes : null;
}

/** Check torso proportions in image pixels and facing from anatomical order along +x (image right).
 * Coverage and agreement are unitless fractions. Only squats can use an opposite view automatically. */
export function checkView(frames: PixelFrame[], { movement, requestedView }: PoseProtocol,
  config: BiomechanicsConfig, times: readonly number[]): ViewCheck {
  const allRatios = frames.map(f => torsoRatios(f, config.minLengthPx));
  const ratios = allRatios.filter(r => r !== null);
  const torsoCoverage = frames.length ? ratios.length / frames.length : 0;
  const full = viewVotes(ratios, config);
  const reference = torsoCoverage >= config.minTorsoCoverage && movement === "arm-raise" &&
    full.candidate === "front" && full.viewAgreement < config.minViewAgreement
    ? armsDownVotes(frames, times, allRatios, config) : null;
  const { candidate, shoulderRatio, hipRatio, viewAgreement, frontAgreement } = reference ?? full;
  const details = { requestedView, shoulderRatio, hipRatio, torsoCoverage, viewAgreement };
  const blocked = { effectiveView: null, effectiveProtocol: null } as const;
  const uncertain = (reason: ViewUncertainty): ViewCheck => ({
    ...details, ...blocked, status: "uncertain", detectedView: "uncertain", reason,
    metricEligibility: movement === "squat" ? "count_only" : "capture_only",
  });
  if (torsoCoverage < config.minTorsoCoverage) return uncertain("low_torso_coverage");
  if (candidate === "uncertain") return uncertain("oblique");
  if (viewAgreement < config.minViewAgreement) return uncertain("inconsistent");
  if (movement === "arm-raise" && candidate === "front" && frontAgreement < config.minViewAgreement) {
    return uncertain("front_back_ambiguous");
  }
  if (movement === "arm-raise" && candidate !== requestedView) {
    return { ...details, ...blocked, status: "conflict", detectedView: candidate, metricEligibility: "capture_only" };
  }
  return {
    ...details, status: candidate === requestedView ? "matched" : "adapted", detectedView: candidate, effectiveView: candidate,
    effectiveProtocol: protocolKeyFor(movement, candidate), metricEligibility: "protocol",
  };
}

export type SideSelectionChain = "squat-side" | "arm-raise-side" | "leg";

/** Anatomical landmark indices for a fixed side, independent of image direction and units. */
export function chainIndices(side: Side, chain: SideSelectionChain) {
  const { shoulder, elbow, wrist, hip, knee, ankle } = joints[side];
  if (chain === "leg") return [hip, ankle];
  if (chain === "squat-side") return [shoulder, hip, knee, ankle];
  return [shoulder, elbow, wrist, hip, knee, ankle];
}

/** Unitless mean over detected frames. Missing or cropped image points contribute zero. */
export function visibilityScore(frames: PoseFrame[], side: Side, chain: SideSelectionChain) {
  const indices = chainIndices(side, chain);
  let sum = 0, count = 0;
  for (const frame of frames) {
    if (!frame.detected) continue;
    for (const index of indices) {
      const point = frame.landmarks[index];
      if (point && isInFrame(point) && Number.isFinite(point.visibility)) sum += point.visibility;
      count++;
    }
  }
  return count ? sum / count : 0;
}

/**
 * Choose the anatomical side with higher mean visibility in the image. A tie or insufficient
 * support leaves the side unresolved.
 */
export function selectSide(frames: PoseFrame[], minVisibility: number, chain: SideSelectionChain): MeasuredSide {
  const left = visibilityScore(frames, "left", chain), right = visibilityScore(frames, "right", chain);
  if (Math.max(left, right) < minVisibility || Math.abs(left - right) < Number.EPSILON) return "none";
  return left > right ? "left" : "right";
}

function cue(target: Point | null, reference: Point | null, threshold: number) {
  if (!target || !reference) return 0;
  const dx = target.x - reference.x;
  return Math.abs(dx) >= threshold ? Math.sign(dx) : 0;
}

/** Facing from nose and toe offsets in image pixels, +x right, −x left, relative to near ear and heel. */
export function inferFacing(frames: PixelFrame[], side: Side, config: BiomechanicsConfig): Facing {
  const j = joints[side];
  let left = 0, right = 0, conflicts = 0;
  for (const f of frames) {
    const shoulder = f[j.shoulder], hip = f[j.hip];
    if (!shoulder || !hip) continue;
    const length = distance(shoulder, hip);
    if (length < config.minLengthPx) continue;
    const threshold = config.minCueRatio * length;
    const head = cue(f[0], f[j.ear] ?? shoulder, threshold);
    const foot = cue(f[j.toe], f[j.heel] ?? f[j.ankle], threshold);
    if (head && foot && head !== foot) conflicts++;
    else if ((head || foot) > 0) right++;
    else if ((head || foot) < 0) left++;
  }
  const total = left + right + conflicts;
  if (Math.max(left, right) < config.minCueFrames || Math.max(left, right) / total < config.minCueAgreement) {
    return "unknown";
  }
  return left > right ? "left" : "right";
}
