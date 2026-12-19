import type { PoseFrame, PoseProtocol } from "@/lib/pose/types";
import type { BiomechanicsConfig } from "./config";
import { joints, midpoint } from "./geometry";
import { quantile } from "./signal";
import type { Facing, MeasuredSide, PixelFrame, Point, Side, ViewCheck } from "./types";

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
  return { shoulder: distance(a, b) / height, hip: distance(c, d) / height };
}

/** Median unsigned shoulder and hip widths relative to shoulder-midpoint to hip-midpoint length in image pixels. */
export function checkView(frames: PixelFrame[], requestedView: PoseProtocol["requestedView"],
  config: BiomechanicsConfig): ViewCheck {
  const ratios = frames.map(f => torsoRatios(f, config.minLengthPx)).filter(r => r !== null);
  const shoulderRatio = quantile(ratios.map(r => r.shoulder));
  const hipRatio = quantile(ratios.map(r => r.hip));
  const torsoCoverage = frames.length ? ratios.length / frames.length : 0;
  let apparentView: ViewCheck["apparentView"] = "uncertain";
  if (torsoCoverage >= config.minTorsoCoverage && shoulderRatio !== null && hipRatio !== null) {
    if (shoulderRatio >= config.frontShoulderMin && hipRatio >= config.frontHipMin) apparentView = "front";
    if (shoulderRatio <= config.sideShoulderMax && hipRatio <= config.sideHipMax) apparentView = "side";
  }
  return {
    requestedView, apparentView, shoulderRatio, hipRatio, torsoCoverage,
    viewMismatch: apparentView !== "uncertain" && apparentView !== requestedView,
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
