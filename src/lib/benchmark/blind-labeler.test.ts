/**
 * Checks Axivley's local labeling server for isolation, path containment, atomic saves and view
 * corrections.
 */

// @vitest-environment node
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { compatibilityCommands } from "../../../scripts/blind-labeler-smoke.mjs";
import { catalogCases } from "./catalog";
import { parseAnnotationManifest } from "./manifest";

const exec = promisify(execFile);
let root: string;
type Labeler = { origin: string; stop: () => Promise<void> };
let children: Labeler[];

beforeEach(async () => {
  root = await mkdtemp(join(await realpath(tmpdir()), "kinema-labeler-test-"));
  children = [];
});
afterEach(async () => {
  await Promise.all(children.map(child => child.stop()));
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function fixture(heldOut = false) {
  const dir = heldOut ? join(root, "held-out") : root;
  const raw = heldOut ? join(dir, "raw") : join(root, "dev", "raw");
  const cases = heldOut ? catalogCases("held-out", true) : catalogCases("dev-tuning").slice(0, 1);
  const manifest = join(dir, "annotations.json");
  const annotations = { schemaVersion: "annotations.v1", cases, extra: "preserved" };
  await mkdir(raw, { recursive: true });
  await Promise.all([
    writeFile(manifest, JSON.stringify(annotations)),
    writeFile(join(raw, `${cases[0].clipId}.MOV`), "0123456789"),
  ]);
  const base = ["--manifest", manifest, "--video-root", root, "--port", "0"];
  return { manifest, annotations, dir, raw, clipId: cases[0].clipId,
    args: heldOut ? [...base, "--splits", "held-out"] : base };
}

async function launch(args: string[], preload?: string): Promise<Labeler> {
  const prefix = preload ? ["--import", pathToFileURL(preload).href] : [];
  const processHandle = spawn(process.execPath, [...prefix, "scripts/blind-labeler.mjs", ...args],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  processHandle.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
  const closed = once(processHandle, "close");
  const lines = createInterface({ input: processHandle.stdout });
  const outcome = await Promise.race([
    once(lines, "line").then(([line]) => line as string),
    closed.then(() => { throw new Error(stderr || "Labeler exited before startup."); }),
  ]);
  const result = { origin: outcome, stop: async () => {
    if (processHandle.exitCode === null && processHandle.signalCode === null) processHandle.kill();
    await closed;
    expect(stderr).toBe("");
  } };
  children.push(result);
  return result;
}

const payload = (clipId: string, revision: string) => ({
  clipId, revision, completeRepCount: 1, reps: [{ startMs: 5, peakOrBottomMs: 15, endMs: 25 }], actualView: "front",
  notes: "Synthetic private note", partials: [44], reviewed: true, expectedViewStatus: "matched", referenceQualityClass: "usable",
});

const post = (origin: string, endpoint: string, body: unknown, source = origin) => fetch(origin + endpoint, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: source }, body: JSON.stringify(body),
});

const status = async (origin: string) => (await fetch(origin + "/api/status")).json();

function wrongHost(origin: string) {
  return new Promise<number | undefined>((resolve, reject) => {
    const outgoing = request(new URL("/api/status", origin), { headers: { Host: "localhost" } }, response => {
      response.resume();
      resolve(response.statusCode);
    });
    outgoing.on("error", reject).end();
  });
}

test("loopback status, byte ranges, and atomic manifest saves make no pose or attempt-log reads", async () => {
  const { args, annotations, manifest, raw, clipId } = await fixture();
  const probe = join(root, "probe.mjs");
  await mkdir(join(root, "dev", "poses"));
  await Promise.all([
    writeFile(join(root, "dev", "poses", `${clipId}.json`), "POSE_SENTINEL"),
    writeFile(join(root, "browser.json"), "ATTEMPT_SENTINEL"),
    writeFile(probe, `
      import fs from 'node:fs';
      import { syncBuiltinESMExports } from 'node:module';
      const guard = (original) => (path, ...args) => {
        if (/(poses|browser\\.json|mediapipe)/i.test(String(path))) {
          process.stderr.write('forbidden file read\\n');
          throw new Error('forbidden file read');
        }
        return original(path, ...args);
      };
      for (const key of ['readFile', 'open']) fs.promises[key] = guard(fs.promises[key].bind(fs.promises));
      for (const key of ['readFile', 'readFileSync', 'open', 'openSync', 'createReadStream']) fs[key] = guard(fs[key].bind(fs));
      syncBuiltinESMExports();
    `),
  ]);
  const badBind = await exec(process.execPath, ["scripts/blind-labeler.mjs", ...args, "--host", "0.0.0.0"]).catch(error => error);
  expect(badBind.code).toBe(1);
  const { origin } = await launch(args, probe);
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  expect(await wrongHost(origin)).toBe(403);
  const page = await fetch(origin);
  expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(await page.text()).toContain("<h1>Axivley blind labeler</h1>");
  const initial = await status(origin);
  expect(initial.clips[0]).toMatchObject({ clipId, state: "pending" });
  expect(JSON.stringify(initial)).not.toMatch(/posePath|requestedProtocol|condition|SENTINEL/u);
  expect(await (await fetch(origin + "/api/protocol/" + clipId)).json()).toMatchObject({ requestedProtocol: "squat-front" });
  const ranged = await fetch(origin + "/api/video/" + clipId, { headers: { Range: "bytes=2-5" } });
  expect(ranged.status).toBe(206);
  expect(ranged.headers.get("content-range")).toBe("bytes 2-5/10");
  expect(await ranged.text()).toBe("2345");
  const head = await fetch(origin + "/api/video/" + clipId, { method: "HEAD", headers: { Range: "bytes=-2" } });
  expect(head.headers.get("content-range")).toBe("bytes 8-9/10");
  expect((await fetch(origin + "/api/video/" + clipId, { headers: { Range: "bytes=90-" } })).status).toBe(416);
  expect((await fetch(origin + "/api/video/%2E%2E%2Fbrowser.json")).status).toBe(404);
  expect((await fetch(origin + "/api/video/OTHER")).status).toBe(404);
  expect(await readFile(join(raw, `${clipId}.MOV`), "utf8")).toBe("0123456789");
  const update = payload(clipId, initial.revision);
  expect((await post(origin, "/api/annotations", update, "http://localhost")).status).toBe(403);
  expect((await post(origin, "/api/annotations", { ...update, completeRepCount: 2 })).status).toBe(400);
  expect((await status(origin)).revision).toBe(initial.revision);
  expect((await post(origin, "/api/annotations", update)).status).toBe(200);
  expect((await post(origin, "/api/annotations", update)).status).toBe(409);
  const saved = JSON.parse(await readFile(manifest, "utf8"));
  expect(saved.extra).toBe("preserved");
  expect(parseAnnotationManifest(saved).cases[0]).toMatchObject({ completeRepCount: 1, reps: update.reps,
    blindLabeler: { notes: update.notes, partials: update.partials, reviewed: true } });
  expect((await status(origin)).clips[0].state).toBe("annotated");
  const second = join(root, "second-pass.json");
  await writeFile(second, JSON.stringify({ ...annotations, cases: annotations.cases.map(entry => ({
    ...entry, actualView: undefined,
  })) }));
  const { origin: secondOrigin } = await launch(args.map(value => value === manifest ? second : value), probe);
  expect(await status(secondOrigin)).toEqual({ revision: expect.any(String), digitization: null, clips: [{
    clipId, movement: "squat", split: "development", actualView: null, state: "pending", nominalFps: null,
    completeRepCount: null, reps: null, notes: "", partials: [], canDigitize: false,
  }] });
  const secondPage = await (await fetch(secondOrigin)).text();
  expect(secondPage).toContain('<div id="protocol" hidden><p id="condition"></p>');
  expect(secondPage).toContain('<tbody id="reps"></tbody>');
  expect(secondPage).not.toMatch(/Standard front|Synthetic private note|POSE_SENTINEL|ATTEMPT_SENTINEL/u);
  expect(parseAnnotationManifest(JSON.parse(await readFile(manifest, "utf8"))).cases[0].completeRepCount).toBe(1);
}, 20_000);

test("redirected video and output directories fail containment", async () => {
  const { args, dir, clipId } = await fixture(true);
  const outside = join(root, "elsewhere");
  await mkdir(outside);
  await writeFile(join(outside, `${clipId}.mp4`), "OUTSIDE");
  await symlink(outside, join(dir, "mp4"), "junction");
  const { origin } = await launch([...args, "--prefer-mp4"]);
  expect((await fetch(origin + "/api/video/" + clipId)).status).toBe(403);
  await expect(exec(process.execPath, ["scripts/blind-labeler.mjs", ...args, "--digitize-out", join(dir, "mp4", "d.json")]))
    .rejects.toMatchObject({ code: 1 });
}, 20_000);

test("actual-view corrections clear stale expectations on the primary and secondary rows", async () => {
  const { args, manifest, clipId, annotations } = await fixture();
  const primary = { ...annotations.cases[0], expectedViewStatus: "matched", expectedEffectiveProtocol: "squat-front" };
  const secondary = { ...primary, requestedProtocol: "squat-side", caseRole: "cross-view", expectedViewStatus: "adapted" };
  await writeFile(manifest, JSON.stringify({ ...annotations, cases: [primary, secondary] }));
  const { origin } = await launch(args);
  const { revision } = await status(origin);
  const { expectedViewStatus, ...initial } = payload(clipId, revision);
  const changed = { ...initial, actualView: "side" };
  expect((await post(origin, "/api/annotations", { ...changed, expectedViewStatus })).status).toBe(400);
  expect((await status(origin)).revision).toBe(revision);
  expect((await post(origin, "/api/annotations", changed)).status).toBe(200);
  expect(parseAnnotationManifest(JSON.parse(await readFile(manifest, "utf8"))).cases).toMatchObject([
    { actualView: "side", expectedViewStatus: null, expectedEffectiveProtocol: null },
    { actualView: "side", expectedViewStatus: null, expectedEffectiveProtocol: null },
  ]);
  const saved = await status(origin);
  expect((await post(origin, "/api/annotations", { ...changed, revision: saved.revision, expectedViewStatus: "adapted" })).status).toBe(200);
  expect(parseAnnotationManifest(JSON.parse(await readFile(manifest, "utf8"))).cases[0]).toMatchObject({
    expectedViewStatus: "adapted", expectedEffectiveProtocol: "squat-side",
  });
}, 20_000);

test("passes an explicit browser as one argument to the nested extraction CLI only", () => {
  const browser = join("Test Browser", "chromium.exe");
  const [batch, benchmark, tune] = compatibilityCommands(root, "manifest.json", "http://127.0.0.1:3000", browser);
  const index = batch.args.indexOf("--browser");
  expect(index).toBeGreaterThan(0);
  expect(batch.args.slice(index, index + 3)).toEqual(["--browser", browser, "--parity"]);
  expect(benchmark.args).not.toContain(browser);
  expect(tune.args).not.toContain(browser);
});

test("digitization resumes validated clicks across restarts and refuses unrelated JSON losslessly", async () => {
  const { args, dir, clipId, manifest } = await fixture(true);
  const output = join(dir, "clicks.json");
  const flags = [...args, "--digitize-out", output];
  const first = await launch(flags);
  const start = (await status(first.origin)).digitization;
  expect(start.clips.map((item: { clipId: string }) => item.clipId)).toEqual(["SQ_HO_01", "SQ_HO_04", "SQ_HO_07", "SQ_HO_08"]);
  const [clip] = start.clips;
  expect(clip.clipId).toBe(clipId);
  clip.frames[0] = { label: "neutral", status: "captured", timestampMs: 12, widthPx: 200, heightPx: 100,
    landmarks: { left_hip: { status: "clicked", x: 0.25, y: 0.6, xPx: 50, yPx: 60 } } };
  expect((await post(first.origin, "/api/digitization", { revision: start.revision, clip })).status).toBe(200);
  await first.stop();
  const resumed = await launch(flags);
  const after = (await status(resumed.origin)).digitization;
  expect(after.clips[0]).toEqual(clip);
  expect((await post(resumed.origin, "/api/digitization", { revision: start.revision, clip })).status).toBe(409);
  clip.frames[1] = { label: "turning", status: "unavailable", reason: "occluded" };
  expect((await post(resumed.origin, "/api/digitization", { revision: after.revision, clip })).status).toBe(200);
  expect(JSON.parse(await readFile(output, "utf8")).clips[0]).toEqual(clip);
  for (const [name, bytes] of Object.entries({ "pose-copy.json": '{"schemaVersion":"kinema.pose.v1"}',
    "manifest-copy.json": '{"schemaVersion":"annotations.v1"}', "malformed.json": "{", "arbitrary.json": "{}" })) {
    const path = join(dir, name);
    await writeFile(path, bytes);
    await expect(exec(process.execPath, ["scripts/blind-labeler.mjs", ...args, "--digitize-out", path]))
      .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("kinema.digitize.v1") });
    expect(await readFile(path, "utf8")).toBe(bytes);
  }
  await expect(exec(process.execPath, ["scripts/blind-labeler.mjs", ...args, "--digitize-out", manifest]))
    .rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("separate digitization JSON") });
}, 25_000);
