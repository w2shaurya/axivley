/** Checks stored Axivley summaries against the History schema before use or export. */

import { protocols } from "@/lib/pose/protocols";
import { videoBasename } from "@/lib/video/local-video";
import { historyNoteMaxLength, historyProtocolKey, historySchemaVersion, includesMediaUrl, type SavedSessionRecord } from "./record";

function shape(input: unknown, required: readonly string[], optional: readonly string[] = []): input is Record<string, unknown> {
  if (input === null || typeof input !== "object" || Object.getPrototypeOf(input) !== Object.prototype) return false;
  return required.every((key) => Object.hasOwn(input, key)) &&
    Object.keys(input).every((key) => required.includes(key) || optional.includes(key));
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const count = (value: unknown): value is number => finite(value) && Number.isSafeInteger(value) && value >= 0;
const positive = (value: unknown): value is number => finite(value) && value > 0;
const text = (value: unknown): value is string => typeof value === "string" && !!value.trim() && !includesMediaUrl(value);
const oneOf = <T extends string>(value: unknown, choices: readonly T[]): value is T =>
  typeof value === "string" && choices.some((choice) => choice === value);
const unit = (value: unknown) => oneOf(value, ["°", "%", "pp", "ms"]);
const arrayOf = (value: unknown, check: (item: unknown) => boolean) => Array.isArray(value) && value.every(check);
const identifier = (value: unknown): value is string => text(value) && /^[\w-]+$/u.test(value);

function uniqueBy<T>(items: readonly T[], key: (item: T) => string | number) {
  return new Set(items.map(key)).size === items.length;
}

function isoDate(value: unknown) {
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function clip(value: unknown) {
  return shape(value, ["fileName", "durationS", "widthPx", "heightPx", "sampleFps"]) &&
    text(value.fileName) && value.fileName === videoBasename(value.fileName) && !/^[a-z]:/i.test(value.fileName) &&
    positive(value.durationS) && count(value.widthPx) && value.widthPx > 0 &&
    count(value.heightPx) && value.heightPx > 0 && positive(value.sampleFps);
}

function protocol(value: unknown) {
  if (!shape(value, ["movement", "requestedView", "label"])) return false;
  const { movement, requestedView, label } = value;
  return oneOf(movement, ["squat", "arm-raise"]) && oneOf(requestedView, ["front", "side"]) &&
    label === protocols[historyProtocolKey({ movement, requestedView })].label;
}

function rep(value: unknown) {
  return shape(value, ["repIndex", "startMs", "peakOrBottomMs", "endMs", "durationMs", "status"]) &&
    count(value.repIndex) && value.repIndex > 0 && count(value.startMs) && count(value.peakOrBottomMs) &&
    count(value.endMs) && value.startMs <= value.peakOrBottomMs && value.peakOrBottomMs <= value.endMs &&
    value.durationMs === value.endMs - value.startMs && oneOf(value.status, ["complete", "partial"]);
}

function repValue(value: unknown) {
  return shape(value, ["repIndex", "value", "timestampMs"]) && count(value.repIndex) && value.repIndex > 0 &&
    (value.value === null || finite(value.value)) && (value.timestampMs === null || count(value.timestampMs));
}

function metric(value: unknown) {
  return shape(value, ["id", "label", "value", "units", "status", "convention", "repValues"]) &&
    identifier(value.id) && text(value.label) && text(value.convention) && unit(value.units) &&
    (value.status === "unavailable" ? value.value === null : oneOf(value.status, ["available", "partial"]) && finite(value.value)) &&
    arrayOf(value.repValues, repValue);
}

function observation(value: unknown) {
  return shape(value, ["id", "category", "severity", "title", "evidence"]) && identifier(value.id) &&
    oneOf(value.category, ["tracking", "depth_range", "alignment", "symmetry", "consistency", "compensation"]) &&
    oneOf(value.severity, ["neutral", "review"]) && text(value.title) &&
    arrayOf(value.evidence, (item) => shape(item, ["metricLabel", "observedValue", "unit"]) &&
      text(item.metricLabel) && finite(item.observedValue) && unit(item.unit));
}

const recordFields = [
  "schemaVersion", "id", "savedAtIso", "clipMeta", "protocol", "configVersion", "rulesVersion",
  "qualityStatus", "analysisStatus", "assessmentStatus", "completeRepCount", "partialRepCount",
  "measuredSide", "facingDirection", "summaryMetrics", "reps", "observations", "limitations",
] as const;

function recordShape(value: unknown): value is SavedSessionRecord {
  if (!shape(value, recordFields, ["note"])) return false;
  return value.schemaVersion === historySchemaVersion && identifier(value.id) && isoDate(value.savedAtIso) &&
    (!Object.hasOwn(value, "note") || (text(value.note) && value.note === value.note.trim() && value.note.length <= historyNoteMaxLength)) &&
    clip(value.clipMeta) && protocol(value.protocol) && text(value.configVersion) && text(value.rulesVersion) &&
    oneOf(value.qualityStatus, ["usable", "caution", "unusable"]) &&
    oneOf(value.analysisStatus, ["assessed", "partial", "unable_to_assess"]) &&
    oneOf(value.assessmentStatus, ["assessed", "limited", "capture_guidance_only"]) &&
    (value.completeRepCount === null || count(value.completeRepCount)) && count(value.partialRepCount) &&
    oneOf(value.measuredSide, ["left", "right", "none"]) && oneOf(value.facingDirection, ["left", "right", "unknown"]) &&
    arrayOf(value.summaryMetrics, metric) && arrayOf(value.reps, rep) && arrayOf(value.observations, observation) &&
    arrayOf(value.limitations, text);
}

/**
 * Validate the saved record shape, protocol, units and nested values before accepting untrusted
 * storage data.
 */
export function isSavedSessionRecord(value: unknown): value is SavedSessionRecord {
  if (!recordShape(value)) return false;
  const { reps, summaryMetrics, observations, completeRepCount, partialRepCount } = value;
  const repIds = new Set(reps.map(({ repIndex }) => repIndex));
  return repIds.size === reps.length && (completeRepCount ?? 0) === reps.filter(({ status }) => status === "complete").length &&
    partialRepCount === reps.filter(({ status }) => status === "partial").length &&
    uniqueBy(observations, ({ id }) => id) && uniqueBy(summaryMetrics, ({ id }) => id) &&
    summaryMetrics.every(({ repValues }) => uniqueBy(repValues, ({ repIndex }) => repIndex) &&
      repValues.every(({ repIndex }) => repIds.has(repIndex)));
}
