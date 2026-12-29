/**
 * Checks Axivley's sampling schedule, file validation, seek readiness, cancellation, timeout and
 * video fit.
 */

import { expect, test, vi } from "vitest";
import { seekVideoFrame, validateVideoFile } from "@/lib/video/local-video";
import { getSampleSchedule } from "@/lib/video/sample-schedule";
import { containVideoRect } from "@/components/assess/pose-overlay";

test("samples start at zero and stay strictly before clip end", () => {
  const schedule = getSampleSchedule(0.1);
  expect(schedule.count).toBe(3);
  expect(Array.from({ length: schedule.count }, (_, i) => schedule.at(i).timestampMs)).toEqual([0, 33, 67]);
  expect(getSampleSchedule(0.100001).count).toBe(4);
  expect(getSampleSchedule(0.01).count).toBe(1);
});

test("validates local video extensions and empty files", () => {
  expect(() => validateVideoFile(new File(["clip"], "VIDEO.MOV"))).not.toThrow();
  expect(() => validateVideoFile(new File(["audio"], "audio.mp3"))).toThrow(/MP4/);
  expect(() => validateVideoFile(new File([], "empty.webm"))).toThrow(/empty/);
});

test("zero and nearly identical seek targets use already-decoded data", async () => {
  const video = document.createElement("video");
  Object.defineProperty(video, "readyState", { value: 2 });
  const set = vi.spyOn(video, "currentTime", "set");
  await expect(seekVideoFrame(video, 0, new AbortController().signal)).resolves.toBe(0);
  await expect(seekVideoFrame(video, 0.0000003, new AbortController().signal)).resolves.toBe(0);
  expect(set).not.toHaveBeenCalled();
});

test("a changed time waits for seeked and decoded data", async () => {
  const video = document.createElement("video");
  let seeking = true;
  let readyState = 1;
  Object.defineProperties(video, {
    readyState: { get: () => readyState },
    seeking: { get: () => seeking },
  });
  const complete = vi.fn();
  const pending = seekVideoFrame(video, 0.5, new AbortController().signal).then(complete);
  seeking = false;
  video.dispatchEvent(new Event("seeked"));
  await Promise.resolve();
  expect(complete).not.toHaveBeenCalled();
  readyState = 2;
  video.dispatchEvent(new Event("loadeddata"));
  await pending;
  expect(complete).toHaveBeenCalledExactlyOnceWith(0.5);
  expect(video.currentTime).toBe(0.5);
});

test("aborting a pending seek detaches its listeners", async () => {
  const video = document.createElement("video");
  const remove = vi.spyOn(video, "removeEventListener");
  const controller = new AbortController();
  const pending = seekVideoFrame(video, 0.5, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  expect(remove).toHaveBeenCalledWith("seeked", expect.any(Function));
});

test("a stalled seek rejects after the timeout", async () => {
  vi.useFakeTimers();
  try {
    const video = document.createElement("video");
    const pending = seekVideoFrame(video, 0, new AbortController().signal);
    const rejection = expect(pending).rejects.toThrow(/too long/);
    await vi.advanceTimersByTimeAsync(15_000);
    await rejection;
  } finally {
    vi.useRealTimers();
  }
});

test("contain geometry retains portrait and landscape dimensions in their letterbox", () => {
  expect(containVideoRect(800, 450, 1080, 1920)).toEqual({ x: 273.4375, y: 0, width: 253.125, height: 450 });
  expect(containVideoRect(360, 640, 1920, 1080)).toEqual({ x: 0, y: 218.75, width: 360, height: 202.5 });
});
