export type SessionSource = "local" | "sample";

export const sampleSelector = "front-squat";
export const sampleHref = `/assess?sample=${sampleSelector}`;
export const syntheticSampleLabel = "Synthetic sample demo";

export function hasSampleSelector(params: Pick<URLSearchParams, "getAll"> | null) {
  const values = params?.getAll("sample");
  return values?.length === 1 && values[0] === sampleSelector;
}
