import type { PoseFrame, PoseProtocol } from "@/lib/pose/types";
import { protocolKeyFor } from "@/lib/pose/protocols";
import type { BiomechanicsConfig } from "./config";
import { joints, midpoint } from "./geometry";
import { quantile } from "./signal";
import type { Facing, MeasuredSide, PixelFrame, Point, Side, ViewCheck, ViewUncertainty } from "./types";

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function torsoRatios(frame: PixelFrame, minLength: number) {
  const l = joints.left, r = joints.right;
  const a = frame[l.shoulder], b = frame[r.shoulder], c = frame[l.hip], d = frame[r.hip];
  const shoulders = midpoint(a, b), hips = midpoint(c, d);
  if (!a || !b || !c || !d || !shoulders || !hips) return null;
  const height = distance(shoulders, hips);
  if (height < minLength) return null;
  const nose = frame[0], leftEar = frame[l.ear], rightEar = frame[r.ear];
  const frontFacing = a.x > b.x && c.x > d.x && !!nose && nose.x >= b.x && nose.x <= a.x &&
    (!leftEar || !rightEar || leftEar.x > rightEar.x);
  return { shoulder: distance(a, b) / height, hip: distance(c, d) / height, frontFacing };
}

function classify(shoulder: number, hip: number, config: BiomechanicsConfig) {
  if (shoulder >= config.frontShoulderMin && hip >= config.frontHipMin) return "front";
  if (shoulder <= config.sideShoulderMax && hip <= config.sideHipMax) return "side";
  return "uncertain";
}

/** Check torso proportions in image pixels and facing from anatomical order along +x (image right).
 * Coverage and agreement are unitless fractions. Only squats can use an opposite view automatically. */
export function checkView(frames: PixelFrame[], { movement, requestedView }: PoseProtocol,
  config: BiomechanicsConfig): ViewCheck {
  const ratios = frames.map(f => torsoRatios(f, config.minLengthPx)).filter(r => r !== null);
  const shoulderRatio = quantile(ratios.map(r => r.shoulder));
  const hipRatio = quantile(ratios.map(r => r.hip));
  const torsoCoverage = frames.length ? ratios.length / frames.length : 0;
  const candidate = shoulderRatio === null || hipRatio === null
    ? "uncertain" : classify(shoulderRatio, hipRatio, config);
  const viewAgreement = candidate === "uncertain" ? 0
    : ratios.filter(({ shoulder, hip }) => classify(shoulder, hip, config) === candidate).length / ratios.length;
  const details = { requestedView, shoulderRatio, hipRatio, torsoCoverage, viewAgreement };
  const blocked = { effectiveView: null, effectiveProtocol: null } as const;
  const uncertain = (reason: ViewUncertainty): ViewCheck => ({
    ...details, ...blocked, status: "uncertain", detectedView: "uncertain", reason,
    metricEligibility: movement === "squat" ? "count_only" : "capture_only",
  });
  if (torsoCoverage < config.minTorsoCoverage) return uncertain("low_torso_coverage");
  if (candidate === "uncertain") return uncertain("oblique");
  if (viewAgreement < config.minViewAgreement) return uncertain("inconsistent");
  if (movement === "arm-raise" && candidate === "front") {
    const frontAgreement = ratios.filter(ratio => ratio.frontFacing && classify(ratio.shoulder, ratio.hip, config) === "front").length / ratios.length;
    if (frontAgreement < config.minViewAgreement) return uncertain("front_back_ambiguous");
  }
  if (movement === "arm-raise" && candidate !== requestedView) {
    return { ...details, ...blocked, status: "conflict", detectedView: candidate, metricEligibility: "capture_only" };
  }
  return {
    ...details, status: candidate === requestedView ? "matched" : "adapted", detectedView: candidate, effectiveView: candidate,
    effectiveProtocol: protocolKeyFor(movement, candidate), metricEligibility: "protocol",
  };
}

function visibilityScore(frames: PoseFrame[], side: Side, chain: "body" | "leg") {
  const { shoulder, elbow, wrist, hip, knee, ankle } = joints[side];
  const indices = chain === "leg" ? [hip, ankle] : [shoulder, elbow, wrist, hip, knee, ankle];
  let sum = 0, count = 0;
  for (const frame of frames) {
    if (!frame.detected) continue;
    for (const index of indices) {
      const v = frame.landmarks[index]?.visibility;
      if (Number.isFinite(v)) sum += v;
      count++;
    }
  }
  return count ? sum / count : 0;
}

/** Anatomical side with higher unitless mean visibility on detected frames, independent of image x. */
export function selectSide(frames: PoseFrame[], minVisibility: number, chain: "body" | "leg" = "body"): MeasuredSide {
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
