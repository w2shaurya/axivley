/** Collects optional decoder timing diagnostics for Axivley's local browser benchmark. */

type DecoderSample = {
  requestedMs: number;
  mediaClockMs: number | null;
  presentedMs: number | null;
  presentedMinusRequestedMs: number | null;
};

type DecoderDiagnostics = {
  samples: DecoderSample[];
  repeatedPresentedFrameCount: number;
  missingPresentationTimestampCount: number;
};

declare global {
  interface Window {
    __kinemaBenchmarkDecoder?: (diagnostics: DecoderDiagnostics) => void;
  }
}

/**
 * Observe requested, media-clock and presented times in milliseconds when the benchmark hook
 * exists. Missing presentation timestamps stay null.
 */
export function observeDecoder(video: HTMLVideoElement) {
  const publish = window.__kinemaBenchmarkDecoder;
  if (typeof publish !== "function") return;

  const samples: DecoderSample[] = [];
  let repeatedPresentedFrameCount = 0;
  let missingPresentationTimestampCount = 0;

  return {
    beforeSeek(requestedMs: number) {
      let presentedMs: number | null = null;
      let handle: number | undefined;
      if (typeof video.requestVideoFrameCallback === "function" && typeof video.cancelVideoFrameCallback === "function") {
        try {
          handle = video.requestVideoFrameCallback((_, metadata) => {
            if (Number.isFinite(metadata?.mediaTime)) presentedMs = metadata.mediaTime * 1000;
          });
        } catch {
          // Some decoders expose the API without supporting callbacks.
        }
      }
      return (mediaClockS: number | null) => {
        if (handle !== undefined) video.cancelVideoFrameCallback(handle);
        if (presentedMs === null) missingPresentationTimestampCount++;
        else if (presentedMs === samples.at(-1)?.presentedMs) repeatedPresentedFrameCount++;
        samples.push({
          requestedMs,
          mediaClockMs: mediaClockS === null ? null : mediaClockS * 1000,
          presentedMs,
          presentedMinusRequestedMs: presentedMs === null ? null : presentedMs - requestedMs,
        });
      };
    },
    finish() {
      publish({ samples, repeatedPresentedFrameCount, missingPresentationTimestampCount });
    },
  };
}
