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
export const initialPlaybackTime = () => 0;
