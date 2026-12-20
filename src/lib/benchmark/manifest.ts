import { protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { Facing, MeasuredSide, ViewCheck } from "@/lib/biomechanics/types";

const tags = ["clean", "opposite_view", "uncertain_view", "static", "wide_stance"] as const;
export const events = ["startMs", "peakOrBottomMs", "endMs"] as const;
export type RepTiming = Record<(typeof events)[number], number>;

export type BenchmarkCase = {
  clipId: string;
  posePath: string;
  requestedProtocol: ProtocolKey;
  expectedEffectiveProtocol: ProtocolKey | null;
  expectedViewStatus: ViewCheck["status"];
  expectedMeasuredSide?: MeasuredSide;
  expectedFacingDirection?: Facing;
  completeRepCount?: number | null;
  reps?: RepTiming[] | null;
  tags: (typeof tags)[number][];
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
  if (status === "uncertain") return effective === null;
  if (status === "conflict") return protocols[request].movement === "arm-raise" && effective === null;
  if (!oneOf(effective, protocolKeys) || protocols[request].movement !== protocols[effective].movement) return false;
  return status === (request === effective ? "matched" : "adapted");
}

function isCase(value: unknown): value is BenchmarkCase {
  if (!isRecord(value)) return false;
  const { clipId, posePath, tags: clipTags, expectedMeasuredSide, expectedFacingDirection } = value;
  return typeof clipId === "string" && /^[A-Z0-9][A-Z0-9_-]{0,63}$/u.test(clipId) && isPosePath(posePath) &&
    Array.isArray(clipTags) && clipTags.every(tag => oneOf(tag, tags)) && validView(value) && validReferences(value) &&
    (expectedMeasuredSide === undefined || oneOf(expectedMeasuredSide, ["left", "right", "none"])) &&
    (expectedFacingDirection === undefined || oneOf(expectedFacingDirection, ["left", "right", "unknown"]));
}

export function parseAnnotationManifest(input: unknown): AnnotationManifest {
  if (!isRecord(input) || input.schemaVersion !== "annotations.v1" || !Array.isArray(input.cases) || !input.cases.length) {
    throw new Error("Expected an annotations.v1 manifest with at least one case.");
  }
  const keys = new Set<string>();
  const paths = new Map<string, string>();
  const cases = input.cases.map((entry: unknown, index) => {
    if (!isCase(entry)) throw new Error(`Invalid annotation case ${index + 1}.`);
    const key = `${entry.clipId}/${entry.requestedProtocol}`;
    if (keys.has(key)) throw new Error(`Duplicate clip and protocol in case ${index + 1}.`);
    if (paths.has(entry.clipId) && paths.get(entry.clipId) !== entry.posePath) {
      throw new Error(`Conflicting pose paths for one clip in case ${index + 1}.`);
    }
    keys.add(key);
    paths.set(entry.clipId, entry.posePath);
    return entry;
  });
  return { schemaVersion: "annotations.v1", cases };
}
