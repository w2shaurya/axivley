/** Defines Axivley's example links, source labels and validation disclosure. */

export type SessionSource = "local" | "sample";

export const sampleSelector = "front-squat";
export const sampleHref = `/assess?sample=${sampleSelector}`;
export const syntheticHref = "/assess?sample=front-squat-synthetic";
export const realSampleLabel = "Real-video example (face-blurred)";
export const realDisclosure = "Axivley’s v8.6 pipeline calculated these results in advance. This demonstration is not part of the validation dataset.";
export const syntheticSampleLabel = "Synthetic sample demo";

/**
 * Recognize exactly one supported sample selector. Missing, duplicate or unknown values leave the
 * ordinary workflow active.
 */
export function sampleKind(params: Pick<URLSearchParams, "getAll"> | null) {
  const values = params?.getAll("sample");
  if (values?.length !== 1) return null;
  if (values[0] === sampleSelector) return "real-video";
  return values[0] === "front-squat-synthetic" ? "synthetic" : null;
}
