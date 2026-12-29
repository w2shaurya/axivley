/** Manages Axivley's opt-in History summaries in browser storage and notifies subscribers. */

import { historySchemaVersion, visibleSavedSession, type SavedSessionRecord } from "./record";
import { isSavedSessionRecord } from "./validate";

export const historyStorageKey = historySchemaVersion;
const changeEvent = "kinema-history-change";

type HistorySnapshot = string | null | undefined;
type HistoryRead = {
  status: "ready" | "recovered" | "unavailable";
  sessions: SavedSessionRecord[];
};

type HistoryWrite = { status: "ok" } | { status: "full" | "unavailable" | "invalid" };

export const historyStorageMessages = {
  unavailable: "Browser storage is unavailable. Allow site data in your browser and try again.",
  full: "Browser storage is full. Delete a saved session in History and try again.",
  invalid: "This summary could not be saved. Check the note for a video or file link and try again.",
  recovered: "Some saved history could not be read. You can export the readable sessions or clear the saved history.",
} as const;

/**
 * Read the raw storage value. Null means no saved history and undefined means storage is
 * unavailable.
 */
export function readHistorySnapshot(): HistorySnapshot {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage.getItem(historyStorageKey);
  } catch {
    return undefined;
  }
}

/**
 * Validate records without writing back. Keep the first valid record per ID and report partial
 * recovery.
 */
export function decodeHistorySnapshot(snapshot: HistorySnapshot): HistoryRead {
  if (snapshot === undefined) return { status: "unavailable", sessions: [] };
  if (snapshot === null) return { status: "ready", sessions: [] };
  try {
    const data = JSON.parse(snapshot);
    if (data?.schemaVersion === historySchemaVersion && Array.isArray(data.sessions) && Object.keys(data).length === 2) {
      const sessions: SavedSessionRecord[] = [];
      const ids = new Set<string>();
      for (const record of data.sessions as unknown[]) {
        if (!isSavedSessionRecord(record) || ids.has(record.id)) continue;
        ids.add(record.id);
        sessions.push(record);
      }
      return { status: sessions.length === data.sessions.length ? "ready" : "recovered", sessions };
    }
  } catch {
    // Keep the original value until the next explicit write or deletion.
  }
  return { status: "recovered", sessions: [] };
}

/** Read and validate the current browser History snapshot. */
export function loadSavedSessions() {
  return decodeHistorySnapshot(readHistorySnapshot());
}

function serializeHistory(sessions: readonly SavedSessionRecord[]) {
  return JSON.stringify({ schemaVersion: historySchemaVersion, sessions });
}

/** Export valid summaries with only visible arm comparisons in the existing History format. */
export function buildHistoryExportJson(sessions: readonly SavedSessionRecord[]) {
  return serializeHistory(sessions.filter(isSavedSessionRecord).map(visibleSavedSession));
}

/** Listen for changes in this tab and other tabs. Return a cleanup function for both listeners. */
export function subscribeToHistory(onChange: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === historyStorageKey || event.key === null) onChange();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changeEvent, onChange);
  };
}

/**
 * Use a browser lock when available to serialize updates. Notify subscribers after a successful
 * write and distinguish quota failures.
 */
async function writeHistory(write: (storage: Storage) => void): Promise<HistoryWrite> {
  if (typeof window === "undefined") return { status: "unavailable" };
  const commit = () => {
    write(window.localStorage);
    window.dispatchEvent(new Event(changeEvent));
  };
  try {
    if (window.navigator.locks) await window.navigator.locks.request(historyStorageKey, commit);
    else commit();
    return { status: "ok" };
  } catch (error) {
    return { status: error instanceof DOMException && error.name === "QuotaExceededError" ? "full" : "unavailable" };
  }
}

/** Validate the summary before saving and skip IDs already present in storage. */
export async function saveSessionRecord(record: SavedSessionRecord): Promise<HistoryWrite> {
  if (!isSavedSessionRecord(record)) return { status: "invalid" };
  return writeHistory((storage) => {
    const { sessions } = decodeHistorySnapshot(storage.getItem(historyStorageKey));
    if (sessions.some(({ id }) => id === record.id)) return;
    storage.setItem(historyStorageKey, serializeHistory([...sessions, record]));
  });
}

/** Remove one matching summary and clear the storage key when the final record is deleted. */
export function deleteSavedSession(id: string) {
  return writeHistory((storage) => {
    const { sessions } = decodeHistorySnapshot(storage.getItem(historyStorageKey));
    const remaining = sessions.filter((record) => record.id !== id);
    if (remaining.length === sessions.length) return;
    if (remaining.length) storage.setItem(historyStorageKey, serializeHistory(remaining));
    else storage.removeItem(historyStorageKey);
  });
}

/** Remove the entire History entry, including unreadable records. */
export function clearSavedSessions() {
  return writeHistory((storage) => storage.removeItem(historyStorageKey));
}
