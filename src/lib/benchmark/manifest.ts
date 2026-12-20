import { protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { Facing, MeasuredSide, ViewCheck } from "@/lib/biomechanics/types";

const tags = ["clean", "opposite_view", "uncertain_view", "static", "wide_stance"] as const;
const splits = ["development", "tuning", "held-out"] as const;
const actualViews = ["front", "side", "oblique", "back"] as const;
export const qualityClasses = ["usable", "caution", "unusable"] as const;
export type ReferenceQualityClass = (typeof qualityClasses)[number];
type CaptureProvenance = { widthPx?: number; heightPx?: number; durationS?: number; nominalFps?: number };
export const events = ["startMs", "peakOrBottomMs", "endMs"] as const;
export type RepTiming = Record<(typeof events)[number], number>;

export type BenchmarkCase = {
  clipId: string;
  posePath: string | null;
  requestedProtocol: ProtocolKey;
  expectedEffectiveProtocol: ProtocolKey | null;
  expectedViewStatus: ViewCheck["status"] | null;
  expectedMeasuredSide?: MeasuredSide;
  expectedFacingDirection?: Facing;
  completeRepCount?: number | null;
  reps?: RepTiming[] | null;
  tags: (typeof tags)[number][];
  split?: (typeof splits)[number];
  condition?: string;
  actualView?: (typeof actualViews)[number];
  captureProvenance?: CaptureProvenance;
  caseRole?: "primary" | "cross-view";
  countEligible?: boolean;
  referenceQualityEligible?: boolean;
  referenceQualityClass?: ReferenceQualityClass;
};

export type AnnotationManifest = { schemaVersion: "annotations.v1"; cases: BenchmarkCase[] };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function oneOf<T>(value: unknown, values: readonly T[]): value is T {
  return values.some(candidate => candidate === value);
}

export function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPosePath(value: unknown): value is string {
  return typeof value === "string" && /\.json$/i.test(value) && !/[:\x00-\x1f]/u.test(value) &&
    value.split(/[\\/]/u).every(part => part && part !== "." && part !== "..");
}

function isTiming(value: unknown): value is RepTiming {
  if (!isRecord(value)) return false;
  const { startMs, peakOrBottomMs, endMs } = value;
  return isNonnegativeInteger(startMs) && isNonnegativeInteger(peakOrBottomMs) && isNonnegativeInteger(endMs) &&
    startMs < endMs && startMs <= peakOrBottomMs && peakOrBottomMs <= endMs;
}

function validReferences(entry: Record<string, unknown>) {
  const { completeRepCount: count, reps } = entry;
  if (count != null && !isNonnegativeInteger(count)) return false;
  if (reps == null) return true;
  return Array.isArray(reps) && (count == null || count === reps.length) &&
    reps.every(isTiming) && reps.every((rep, index) => index === 0 || rep.startMs >= reps[index - 1].endMs);
}

function validView(entry: Record<string, unknown>) {
  const { requestedProtocol: request, expectedEffectiveProtocol: effective, expectedViewStatus: status } = entry;
  if (!oneOf(request, protocolKeys)) return false;
  if (status === null || status === "uncertain") return effective === null;
  if (status === "conflict") return protocols[request].movement === "arm-raise" && effective === null;
  if (!oneOf(effective, protocolKeys) || protocols[request].movement !== protocols[effective].movement) return false;
  return status === (request === effective ? "matched" : "adapted");
}

function validProvenance(value: unknown) {
  if (value === undefined) return true;
  if (!isRecord(value)) return false;
  const { widthPx, heightPx, durationS, nominalFps } = value;
  return [widthPx, heightPx].every(item => item === undefined || (isNonnegativeInteger(item) && item > 0)) &&
    [durationS, nominalFps].every(item => item === undefined ||
      (typeof item === "number" && Number.isFinite(item) && item > 0));
}

function validMetadata(entry: Record<string, unknown>) {
  const { split, condition, actualView, captureProvenance, caseRole, countEligible,
    referenceQualityEligible, referenceQualityClass } = entry;
  return (split === undefined || oneOf(split, splits)) &&
    (condition === undefined || (typeof condition === "string" && condition.trim().length > 0)) &&
    (actualView === undefined || oneOf(actualView, actualViews)) && validProvenance(captureProvenance) &&
    (caseRole === undefined || oneOf(caseRole, ["primary", "cross-view"])) &&
    [countEligible, referenceQualityEligible].every(item => item === undefined || typeof item === "boolean") &&
    (referenceQualityClass === undefined || oneOf(referenceQualityClass, qualityClasses));
}

function isCase(value: unknown): value is BenchmarkCase {
  if (!isRecord(value)) return false;
  const { clipId, posePath, tags: clipTags, expectedMeasuredSide, expectedFacingDirection } = value;
  return typeof clipId === "string" && /^[A-Z0-9][A-Z0-9_-]{0,63}$/u.test(clipId) &&
    (posePath === null || isPosePath(posePath)) && validMetadata(value) &&
    Array.isArray(clipTags) && clipTags.every(tag => oneOf(tag, tags)) && validView(value) && validReferences(value) &&
    (expectedMeasuredSide === undefined || oneOf(expectedMeasuredSide, ["left", "right", "none"])) &&
    (expectedFacingDirection === undefined || oneOf(expectedFacingDirection, ["left", "right", "unknown"]));
}

export function parseAnnotationManifest(input: unknown): AnnotationManifest {
  if (!isRecord(input) || input.schemaVersion !== "annotations.v1" || !Array.isArray(input.cases) || !input.cases.length) {
    throw new Error("Expected an annotations.v1 manifest with at least one case.");
  }
  const keys = new Set<string>();
  const groups = new Map<string, BenchmarkCase[]>();
  const cases = input.cases.map((entry: unknown, index) => {
    if (!isCase(entry)) throw new Error(`Invalid annotation case ${index + 1}.`);
    const key = `${entry.clipId}/${entry.requestedProtocol}`;
    if (keys.has(key)) throw new Error(`Duplicate clip and protocol in case ${index + 1}.`);
    const group = groups.get(entry.clipId) ?? [];
    if (group.length && group[0].posePath !== entry.posePath) {
      throw new Error(`Conflicting pose paths for one clip in case ${index + 1}.`);
    }
    if (entry.split !== undefined && group.some(other => other.split !== undefined && other.split !== entry.split)) {
      throw new Error(`Conflicting splits for one clip in case ${index + 1}.`);
    }
    keys.add(key);
    group.push(entry);
    groups.set(entry.clipId, group);
    return entry;
  });
  for (const group of groups.values()) {
    if (group.filter(entry => entry.caseRole === "primary").length > 1 || group.every(entry => entry.caseRole === "cross-view")) {
      throw new Error("Each clip must have one primary or a request with no case role.");
    }
  }
  return { schemaVersion: "annotations.v1", cases };
}
