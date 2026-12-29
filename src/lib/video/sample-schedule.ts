/** Defines Axivley's deterministic clip sampling grid for extraction and example verification. */

export const defaultSampleFps = 30;

/**
 * Convert duration in seconds and sampling frequency in Hz into frame times before the clip end.
 * Round inference timestamps to integer milliseconds.
 */
export function getSampleSchedule(durationS: number, sampleFps = defaultSampleFps) {
  if (!Number.isFinite(durationS) || durationS <= 0) throw new RangeError("Invalid video duration.");
  if (!Number.isFinite(sampleFps) || sampleFps <= 0 || sampleFps > 1000) {
    throw new RangeError("Sample rate must be greater than 0 and at most 1000 FPS.");
  }
  const estimate = Math.ceil(durationS * sampleFps);
  const count = Math.max(1, (estimate - 1) / sampleFps >= durationS ? estimate - 1 : estimate);
  return {
    count,
    at(index: number) {
      const timeS = index / sampleFps;
      const timestampMs = Math.min(Math.round(timeS * 1000), Math.ceil(durationS * 1000) - 1);
      return { timeS, timestampMs };
    },
  };
}
