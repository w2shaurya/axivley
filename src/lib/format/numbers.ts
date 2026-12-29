/** Formats Axivley's measurements and clip times for display while preserving the underlying values. */

type Unit = "%" | "pp" | "°" | "ms";
type Value = number | null | undefined;

/** Increase precision when rounding would hide which side of a threshold the value falls on. */
function decimal(value: number, places: number, signed: boolean, thresholds: readonly number[]): string {
  const rounded = Number(value.toFixed(places));
  const boundary = thresholds.find(limit => Math.abs(rounded) === limit && Math.abs(value) !== limit);
  if (boundary !== undefined) {
    if (places < 3) return decimal(value, places + 1, signed, thresholds);
    return (value > rounded ? ">" : "<") + decimal(rounded, 1, signed, []);
  }
  return (signed && rounded > 0 ? "+" : "") + rounded.toFixed(places);
}

/**
 * Display degrees, percent, percentage points or milliseconds with optional signs. Missing and
 * non-finite readings stay unavailable.
 */
export function formatMeasurement(value: Value, unit: Unit, signed = unit === "pp", thresholds: readonly number[] = []) {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const places = unit === "ms" ? 0 : 1;
  const suffix = unit === "°" || unit === "%" ? unit : "\u00a0" + unit;
  return decimal(value, places, signed, thresholds) + suffix;
}

/** Convert clip milliseconds to seconds for display with the requested decimal precision. */
export function formatTime(ms: Value, places: 1 | 2 | 3 = 3, signed = false) {
  if (ms == null || !Number.isFinite(ms)) return "Unavailable";
  return decimal(ms / 1000, places, signed, []) + "\u00a0s";
}
