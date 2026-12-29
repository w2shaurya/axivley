/**
 * Provide a millisecond snapshot and subscription for React consumers. Notify listeners only when
 * the time changes.
 */
/** Shares Axivley's playback position between replay, chart and repetition controls. */

export function createReplayClock() {
  let timestampMs = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => timestampMs,
    publish(value: number) {
      if (value === timestampMs) return;
      timestampMs = value;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type ReplayClock = ReturnType<typeof createReplayClock>;
/** Supply zero as the server snapshot before the browser publishes playback time. */
export const initialPlaybackTime = () => 0;
