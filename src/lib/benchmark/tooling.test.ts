/**
 * Checks Axivley's benchmark tools for safe paths, report preservation, download retries and
 * failure reporting.
 */

// @vitest-environment node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { runPoseDownloads } from "../../../scripts/batch-browser.mjs";
import { saveReports } from "../../../scripts/benchmark.mjs";
import { findVideo } from "../../../scripts/batch-extract.mjs";
import { catalogCases, scaffoldManifest } from "./catalog";
import { compareParity, replayParityCase } from "./parity";
import { syntheticBenchmarkCases } from "./synthetic";

const exec = promisify(execFile);
let temp: string;

beforeEach(async () => { temp = await mkdtemp(join(tmpdir(), "kinema-tooling-test-")); });
afterEach(async () => { await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

function cli(script: string, ...args: string[]) {
  return exec(process.execPath, [`scripts/${script}.mjs`, ...args], { timeout: 25_000, windowsHide: true });
}

async function json(path: string, data: unknown) {
  await writeFile(path, JSON.stringify(data));
}

test("report output accepts case-only canonical differences on Windows", async () => {
  const root = await realpath(temp);
  await mkdir(join(root, "Reports"));
  if (process.platform !== "win32") {
    await symlink(join(root, "Reports"), join(root, "reports"), "dir");
    await expect(saveReports("case", {}, "", root)).rejects.toThrow("private reports");
    return;
  }
  await saveReports("case", {}, "ok", root);
  expect(await readFile(join(root, "Reports", "case.md"), "utf8")).toBe("ok");
});

test.each(["private", "reports"])("refuses a redirected %s directory", async name => {
  const root = join(temp, "private");
  const outside = join(temp, "outside");
  await mkdir(outside);
  if (name === "reports") await mkdir(root);
  await symlink(outside, name === "private" ? root : join(root, "reports"),
    process.platform === "win32" ? "junction" : "dir");
  await expect(saveReports("escape", {}, "", root)).rejects.toThrow("private reports");
  expect(await readdir(outside)).toEqual([]);
});

test("refuses report traversal and preserves existing files", async () => {
  await expect(saveReports("../escape", {}, "", temp)).rejects.toThrow("report name");
  await saveReports("saved", { value: 1 }, "original", temp);
  const path = join(temp, "reports", "saved.json");
  const original = await readFile(path);
  await expect(saveReports("saved", { value: 2 }, "replacement", temp)).rejects.toThrow("private reports");
  expect(await readFile(path)).toEqual(original);
  expect(await readFile(join(temp, "reports", "saved.md"), "utf8")).toBe("original");
});

test.each(["cdp_timeout", "no_start", "canceled", "incomplete", "unreadable"] as const)(
  "recovers from %s in the same review and reads the finalized file without a terminal event", async reason => {
    const origin = "http://127.0.0.1:3000";
    const guid = "11111111-1111-1111-1111-111111111111";
    const dirs: string[] = [];
    let listener: (method: string, event: object) => void = () => {};
    let clicks = 0, privacyChecks = 0, cancels = 0;
    const devtools = {
      async send(method: string, params: { downloadPath?: string }) {
        if (method === "Browser.setDownloadBehavior") dirs.push(params.downloadPath!);
        if (method === "Browser.cancelDownload") cancels++;
      },
      watch(_: unknown, callback: typeof listener) { listener = callback; },
      unwatch() { listener = () => {}; },
    };
    const begin = (frameId = "frame") => listener("Browser.downloadWillBegin", { frameId, url: `blob:${origin}/fixture`, guid });
    const state = (value: string) => listener("Browser.downloadProgress", { guid, state: value });
    const page = {
      async send() { return { frameTree: { frame: { id: "frame" } } }; },
      async evaluate() {
        clicks++;
        if (clicks === 1) {
          if (reason === "cdp_timeout") throw new Error("Runtime.evaluate timed out.");
          begin("unrelated-frame");
          if (reason !== "no_start") begin();
          if (reason === "canceled") state("canceled");
          if (reason === "unreadable") state("completed");
          if (reason === "incomplete") await writeFile(join(dirs[0], guid + ".crdownload"), "unfinished");
        } else {
          begin();
          await writeFile(join(dirs[1], guid), "{}");
        }
        return true;
      },
    };
    const outcome = await runPoseDownloads(devtools, page, "context", temp, origin, async () => ++privacyChecks > 0, 50);
    expect(outcome.bytes?.toString()).toBe("{}");
    expect(outcome.downloadFailures).toEqual([reason]);
    expect(new Set(dirs).size).toBe(2);
    expect(clicks).toBe(2);
    expect(privacyChecks).toBe(2);
    expect(cancels).toBe(Number(reason === "incomplete"));
  },
);

test("stops after two download timeouts and reports only reason codes", async () => {
  const devtools = { async send() {}, watch() {}, unwatch() {} };
  const page = { async send() { return { frameTree: { frame: { id: "frame" } } }; }, async evaluate() { return true; } };
  const outcome = await runPoseDownloads(devtools, page, "context", temp, "http://127.0.0.1:3000", async () => true, 5);
  expect(outcome).toEqual({ stage: "download", downloadFailures: ["no_start", "no_start"] });
});

test("waits for the final file after Chromium reports completion", async () => {
  const origin = "http://127.0.0.1:3000";
  const guid = "11111111-1111-1111-1111-111111111111";
  let directory = "";
  let listener: (method: string, event: object) => void = () => {};
  let write = Promise.resolve();
  const devtools = {
    async send(_: string, params: { downloadPath?: string }) { if (params.downloadPath) directory = params.downloadPath; },
    watch(_: unknown, callback: typeof listener) { listener = callback; },
    unwatch() { listener = () => {}; },
  };
  const page = {
    async send() { return { frameTree: { frame: { id: "frame" } } }; },
    async evaluate() {
      listener("Browser.downloadWillBegin", { frameId: "frame", url: `blob:${origin}/fixture`, guid });
      listener("Browser.downloadProgress", { guid, state: "completed" });
      write = new Promise<void>((resolve, reject) => {
        setTimeout(() => { writeFile(join(directory, guid), "{}").then(resolve, reject); }, 20);
      });
      return true;
    },
  };
  const outcome = await runPoseDownloads(devtools, page, "context", temp, origin, async () => true, 500);
  await write;
  expect(outcome.bytes?.toString()).toBe("{}");
  expect(outcome.downloadFailures).toEqual([]);
});

test("catalog scaffolds the locked cases with blank blind labels and exact mismatch requests", () => {
  const { cases } = scaffoldManifest("dev-tuning", false);
  expect(cases.filter(entry => entry.split === "development")).toHaveLength(8);
  expect(cases.filter(entry => entry.split === "tuning")).toHaveLength(16);
  expect(cases.find(entry => entry.clipId === "AR_MISMATCH_DEV_01")).toMatchObject({
    actualView: "side", requestedProtocol: "raise-front", posePath: "dev/poses/AR_MISMATCH_DEV_01.json",
    completeRepCount: null, reps: null, expectedViewStatus: null,
  });
  expect(cases.find(entry => entry.clipId === "SQ_TUNE_08")).toMatchObject({
    actualView: "side", requestedProtocol: "squat-front", posePath: "tuning/poses/SQ_TUNE_08.json",
  });
  const full = catalogCases("held-out");
  expect(full).toHaveLength(48);
  expect(full.map(entry => entry.clipId)).toEqual(["SQ", "AR"].flatMap(prefix =>
    Array.from({ length: 24 }, (_, i) => `${prefix}_HO_${String(i + 1).padStart(2, "0")}`)));
  expect(full.filter(entry => entry.clipId.startsWith("SQ_") && entry.actualView === "side" && /higher camera/iu.test(entry.condition ?? ""))).toEqual([]);
  expect(catalogCases("held-out", true)).toEqual(full.slice(0, 24));
  expect(full.find(entry => entry.clipId === "SQ_HO_19")).toMatchObject({
    actualView: "front", requestedProtocol: "squat-side", posePath: "poses/SQ_HO_19.json",
  });
  expect(full.find(entry => entry.clipId === "AR_HO_20")).toMatchObject({ actualView: "side", requestedProtocol: "raise-front" });
  expect(() => scaffoldManifest("held-out", true, { schemaVersion: "annotations.v1", cases: full }))
    .toThrow("outside the selected catalog");
});

test("init-manifest refuses overwrite and preserves existing annotations without changing their paths", async () => {
  const out = join(temp, "annotations.json");
  const entry = { ...catalogCases("dev-tuning")[0], posePath: "existing.json", completeRepCount: 1,
    reps: [{ startMs: 10, peakOrBottomMs: 20, endMs: 30 }], tags: ["clean"], extra: "keep" };
  const original = { schemaVersion: "annotations.v1", cases: [entry] };
  await json(out, original);
  const args = ["--target", "dev-tuning", "--out", out];
  await expect(cli("init-manifest", ...args)).rejects.toMatchObject({ code: 1 });
  expect(JSON.parse(await readFile(out, "utf8"))).toEqual(original);
  await cli("init-manifest", ...args, "--preserve-existing");
  const updated = JSON.parse(await readFile(out, "utf8"));
  expect(updated.cases).toHaveLength(24);
  expect(updated.cases[0]).toEqual(entry);
}, 30_000);

async function importFixture() {
  const from = join(temp, "source");
  const dest = join(temp, "destination");
  const order = join(temp, "order.txt");
  await mkdir(from);
  await Promise.all([
    writeFile(join(from, "IMG_10.MOV"), "ten"),
    writeFile(join(from, "IMG_2.mp4"), "two"),
    writeFile(order, "SQ_CROP_DEV_01\nAR_TUNE_06\n"),
  ]);
  return { from, dest, order, args: ["--batch", "1", "--from", from, "--dest", dest, "--order", order] };
}

test("importer dry-runs a subset without mutations and applies natural filename order", async () => {
  const { from, dest, args } = await importFixture();
  const dry = await cli("import-clips", ...args);
  expect(dry.stdout).toContain('1 → "IMG_2.mp4" → dev/raw/SQ_CROP_DEV_01.mp4');
  expect(dry.stdout).toContain('2 → "IMG_10.MOV" → tuning/raw/AR_TUNE_06.MOV');
  await expect(readdir(dest)).rejects.toMatchObject({ code: "ENOENT" });
  await cli("import-clips", ...args, "--apply");
  expect(await readFile(join(dest, "dev", "raw", "SQ_CROP_DEV_01.mp4"), "utf8")).toBe("two");
  expect(await readFile(join(dest, "tuning", "raw", "AR_TUNE_06.MOV"), "utf8")).toBe("ten");
  expect(await readFile(join(from, "IMG_10.MOV"), "utf8")).toBe("ten");
  await expect(cli("import-clips", ...args, "--apply")).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Destination already") });
}, 30_000);

test("importer rejects a count mismatch, duplicate IDs and tied mtimes without copying", async () => {
  const { from, dest, order, args } = await importFixture();
  const timestamp = new Date("2025-01-01T00:00:00Z");
  await Promise.all(["IMG_10.MOV", "IMG_2.mp4"].map(name => utimes(join(from, name), timestamp, timestamp)));
  await expect(cli("import-clips", ...args, "--sort", "mtime", "--apply"))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("times tie") });
  await writeFile(order, "SQ_CROP_DEV_01\n");
  await expect(cli("import-clips", ...args, "--apply"))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("2 source videos for 1 ordered clip IDs") });
  await writeFile(order, "SQ_CROP_DEV_01\nSQ_CROP_DEV_01\n");
  await expect(cli("import-clips", ...args, "--apply"))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("duplicate clip ID") });
  await writeFile(order, "SQ_HO_01\nSQ_CROP_DEV_01\n");
  await expect(cli("import-clips", ...args, "--apply"))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("selected catalog") });
  await expect(readdir(dest)).rejects.toMatchObject({ code: "ENOENT" });
}, 30_000);

test("parity compares complete reps, review labels and full-precision evidence", () => {
  const { entry, pose } = syntheticBenchmarkCases()[1];
  const replay = replayParityCase(entry, pose);
  expect(replay.completeRepCount).toBe(3);
  expect(replay.observations.length).toBeGreaterThan(0);
  expect(compareParity(structuredClone(replay), replay)).toEqual({ status: "match" });
  const changed = structuredClone(replay);
  changed.completeRepCount = 0;
  for (const field of ["detail", "cue"] as const) {
    const altered = structuredClone(replay);
    altered.observations[0][field] = "Different wording";
    expect(compareParity(altered, replay)).toEqual({ status: "different", fields: [`observations[0].${field}`] });
  }
  const altered = structuredClone(replay);
  altered.frontSquat!.knees.right.thresholdPct++;
  altered.frontSquat!.knees.right.peak!.timestampMs++;
  expect(compareParity(altered, replay).status).toBe("different");
  changed.observations[0].title = "Different label";
  changed.reps[0].startMs += 1;
  expect(compareParity(changed, replay)).toEqual({
    status: "different", fields: ["completeRepCount", "reps[0].startMs", "observations[0].title"],
  });
  expect(compareParity(null, replay)).toEqual({ status: "missing", reason: "browser_snapshot_missing" });
  expect(compareParity({ ...replay, configVersion: "8.2" }, replay)).toEqual({ status: "missing", reason: "version_mismatch" });
});

test("benchmark counts missing paths, absent files, unreadable inputs and corrupt JSON without rule outcomes", async () => {
  const manifest = join(temp, "annotations.json");
  const { entry } = syntheticBenchmarkCases()[0];
  const cases = [null, "absent.json", "directory.json", "corrupt.json"].map((posePath, index) =>
    ({ ...entry, clipId: `INPUT_${index}`, posePath }));
  await json(manifest, { schemaVersion: "annotations.v1", cases });
  await mkdir(join(temp, "directory.json"));
  await writeFile(join(temp, "corrupt.json"), "{");
  const { stdout } = await cli("benchmark", "--manifest", manifest);
  expect(stdout).toContain("Failed inputs 4/4 (pose_path_missing 1/4, pose_missing 1/4, pose_unreadable 1/4, pose_invalid 1/4)");
  expect(stdout).toContain("Exact count matches 0/4. Count MAE — reps with coverage 0/4. Unavailable 4/4.");
  expect(stdout).toContain("Matched 0/12 reference reps and 0/0 predicted reps. Missed 12/12.");
  expect(stdout).toContain("Applicable rules 0 = 0 neutral + 0 review + 0 within band without observation + 0 suppressed.");
  expect(stdout).toContain("Summary measurements available 0, unavailable 0.");
  expect(stdout).toContain("Rule suppressions 0. Partial suppressions 0.");
}, 30_000);

test("standalone parity reports a missing snapshot and an unattempted case", async () => {
  const manifest = join(temp, "annotations.json");
  const browser = join(temp, "browser.json");
  const out = join(temp, "parity.json");
  const cases = catalogCases("dev-tuning").slice(0, 2);
  await json(manifest, { schemaVersion: "annotations.v1", cases });
  const manifestDigest = createHash("sha256").update(await readFile(manifest)).digest("hex");
  await json(browser, { formatVersion: 1, manifestDigest,
    selected: cases.map(entry => `${entry.clipId}/${entry.requestedProtocol}`),
    attempts: [{ clipId: cases[0].clipId, requestedProtocol: cases[0].requestedProtocol, split: "development", status: "skipped" }] });
  await expect(cli("parity", "--manifest", manifest, "--browser-log", browser, "--out-report", out))
    .rejects.toMatchObject({ code: 1 });
  expect(JSON.parse(await readFile(out, "utf8"))).toMatchObject({
    attempted: 0, loggedCases: 1, comparable: 0, matching: 0, missing: 2,
    pairs: [{ reason: "browser_snapshot_missing" }, { reason: "browser_not_attempted" }],
  });
}, 30_000);

test("identifies the exact chosen raw MOV or preferred MP4 by basename and bytes", async () => {
  const [entry] = catalogCases("dev-tuning");
  const raw = join(temp, "dev", "raw"), alternate = join(temp, "dev", "mp4");
  await Promise.all([mkdir(raw, { recursive: true }), mkdir(alternate, { recursive: true })]);
  for (const [directory, extension, source] of [[raw, "MOV", "raw"], [alternate, "MP4", "mp4"]]) {
    await writeFile(join(directory, `${entry.clipId}.${extension}`), source);
  }
  for (const [extension, source] of [["MOV", "raw"], ["MP4", "mp4"]]) {
    const chosen = await findVideo(temp, entry, source === "mp4", undefined);
    expect(chosen.identity).toEqual({ source, sourceFileName: `${entry.clipId}.${extension}`,
      sourceVideoSha256: createHash("sha256").update(source).digest("hex") });
    expect(await readFile(chosen.path, "utf8")).toBe(source);
  }
});

test("held-out seal covers the manifest, raw catalog, and an MP4 alternate and fails on tampering", async () => {
  const dir = join(temp, "held-out");
  const manifest = join(dir, "annotations.json");
  const lock = join(dir, "seal.sha256");
  const cases = catalogCases("held-out", true);
  await Promise.all(["raw", "mp4"].map(name => mkdir(join(dir, name), { recursive: true })));
  await json(manifest, { schemaVersion: "annotations.v1", cases });
  await Promise.all(cases.map(entry => writeFile(join(dir, "raw", `${entry.clipId}.MOV`), entry.clipId)));
  const alternate = join(dir, "mp4", "SQ_HO_01.mp4");
  await writeFile(alternate, "alternate");
  await cli("lock-heldout", "--create", "--dir", dir, "--manifest", manifest, "--out", lock);
  const verify = ["--verify", "--dir", dir, "--file", lock];
  expect((await cli("lock-heldout", ...verify)).stdout).toContain("Verified 26 held-out checksums");
  await writeFile(alternate, "changed");
  await expect(cli("lock-heldout", ...verify)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("checksum mismatch") });
  await writeFile(alternate, "alternate");
  await writeFile(join(dir, "raw", "SQ_HO_01.MOV"), "changed");
  await expect(cli("lock-heldout", ...verify)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("checksum mismatch") });
}, 30_000);

test.each(["held-out", "held_out"])("batch extraction rejects an unsealed %s manifest before producing a log", async split => {
  const manifest = join(temp, "annotations.json");
  const out = join(temp, "attempts.json");
  await json(manifest, { schemaVersion: "annotations.v1", cases: [{ ...catalogCases("held-out", true)[0], split }] });
  await expect(cli("batch-extract", "--manifest", manifest, "--video-root", join(temp, "absent"), "--out-log", out))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Held-out cases require") });
  await expect(readFile(out)).rejects.toMatchObject({ code: "ENOENT" });
}, 30_000);

test("parity rejects side, facing, source, status or movement-quality drift", () => {
  const { entry, pose } = syntheticBenchmarkCases()[2];
  const replay = replayParityCase(entry, pose);
  expect(replay).toMatchObject({ measuredSide: "right", facingDirection: "right", trackingSource: "right", analysisStatus: "assessed" });
  for (const [field, value] of Object.entries({ measuredSide: "left", facingDirection: "unknown", trackingSource: "none",
    analysisStatus: "partial", analysisReasons: ["incomplete_measurement"] })) {
    expect(compareParity({ ...replay, [field]: value }, replay)).toEqual({ status: "different", fields: [field] });
  }
  const changed = structuredClone(replay);
  changed.movementQuality.trackingQualityClass = "caution";
  expect(compareParity(changed, replay)).toEqual({ status: "different", fields: ["movementQuality.trackingQualityClass"] });
  expect(compareParity({ configVersion: "8.5", rulesVersion: "8.5" }, replay)).toEqual({ status: "missing", reason: "version_mismatch" });
});
