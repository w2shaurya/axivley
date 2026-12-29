/** Checks Axivley's example asset integrity, exact review reproduction and synthetic fallback. */

// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { preview } from "./preview";
import { decodeReview, loadRealVideo } from "./real-video";
import { loadExample } from "./session";

const directory = "public/examples/front-squat/v1/";
const json = readFileSync(directory + "review.json");
const asset = JSON.parse(json.toString());

afterEach(() => vi.unstubAllGlobals());

it("verifies both assets and reproduces the entire review and preview from the decoded frames", async () => {
  vi.stubGlobal("fetch", vi.fn((url: string) => new Response(readFileSync("public" + url))));
  const { review, video } = await loadRealVideo(new AbortController().signal);
  expect(video.size).toBeLessThanOrEqual(3_000_000);
  expect(json.length).toBeLessThanOrEqual(1_500_000);
  expect(review.result.frames).toHaveLength(864);
  expect(JSON.parse(JSON.stringify(reviewExtraction(review.result)))).toEqual(review);
  const target = review.assessment.observations.find(item => item.jumpTarget)!;
  expect(preview).toEqual({ count: review.analysis.completeRepCount, title: target.title,
    timestampMs: target.jumpTarget?.timestampMs, repIndex: target.jumpTarget?.repIndex });
  expect(review.assessment.frontSquat?.hip.peak).toMatchObject({
    repIndex: 3, timestampMs: 16600, offsetPct: 15.406619585457854,
    change: { changePp: 9.324117891471332 },
  });
});

it.each([
  { rulesVersion: "8.5" }, { configVersion: "8.5" }, { frameCount: 0 }, { videoSha256: "bad" },
  { exampleType: "synthetic" }, { privacyNote: "" }, { durationSec: 0 }, { width: 0 }, { height: 0 },
])("rejects an invalid manifest %o", async fields => {
  await expect(decodeReview({ ...asset, manifest: { ...asset.manifest, ...fields } })).rejects.toThrow();
});

it("rejects missing timestamps and truncated landmark data", async () => {
  const { result } = asset;
  for (const frames of [{ timestampsMs: [] }, { data: "" }]) {
    await expect(decodeReview({ ...asset, result: { ...result, frames: { ...result.frames, ...frames } } })).rejects.toThrow();
  }
});

it.each(["review.json", "demo.mp4"])("falls back when %s is corrupted", async file => {
  vi.stubGlobal("fetch", vi.fn((url: string) => new Response(url.endsWith(file) ? "bad" : json)));
  const loaded = await loadExample(1, "real-video", new AbortController().signal);
  expect(loaded.kind).toBe("fallback");
  expect(loaded.sample.analysis.completeRepCount).toBe(3);
});
