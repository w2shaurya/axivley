/** Exercises Axivley's batch extraction, offline parity and resume behavior with generated inputs. */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { parseArgs, promisify } from "node:util";
import { findBrowser, pageFor, productionOrigin, waitFor, withBrowser } from "./browser-cdp.mjs";
import { isMain, withBenchmarkModules } from "./benchmark-files.mjs";

const run = promisify(execFile);

/** Encode 24 synthetic frames at 12 Hz in Chromium with WebCodecs timestamps in microseconds. */
async function encodeFixture() {
  const bytes = value => {
    const array = new Uint8Array(value.byteLength);
    value.copyTo(array);
    return btoa(Array.from(array, byte => String.fromCharCode(byte)).join(""));
  };
  const canvas = new OffscreenCanvas(320, 240);
  const draw = canvas.getContext("2d");
  const samples = [];
  let description;
  let encoderError;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      if (metadata.decoderConfig?.description) {
        const config = new Uint8Array(metadata.decoderConfig.description);
        description = btoa(Array.from(config, byte => String.fromCharCode(byte)).join(""));
      }
      samples.push({ data: bytes(chunk), key: chunk.type === "key", timestamp: chunk.timestamp });
    },
    error: error => { encoderError = error.message; },
  });
  encoder.configure({ codec: "avc1.42001f", width: 320, height: 240, framerate: 12, bitrate: 250_000,
    latencyMode: "realtime", hardwareAcceleration: "prefer-software", avc: { format: "avc" } });
  for (let index = 0; index < 24; index++) {
    draw.fillStyle = "#eceae0";
    draw.fillRect(0, 0, 320, 240);
    draw.fillStyle = "#264651";
    draw.fillRect(86 + index * 4, 64, 46, 116);
    draw.fillStyle = "#4e8b9a";
    draw.fillRect(120, 12 + index * 3, 80, 28);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(index * 1_000_000 / 12), duration: 83_333 });
    encoder.encode(frame, { keyFrame: index === 0 });
    frame.close();
  }
  await encoder.flush();
  encoder.close();
  if (encoderError) throw new Error(encoderError);
  return { description, samples, width: 320, height: 240 };
}

const ascii = value => Buffer.from(value, "ascii");
const u16 = (...values) => {
  const buffer = Buffer.alloc(values.length * 2);
  values.forEach((value, index) => buffer.writeUInt16BE(value, index * 2));
  return buffer;
};
const u32 = (...values) => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => buffer.writeUInt32BE(value, index * 4));
  return buffer;
};
const box = (name, ...parts) => Buffer.concat([u32(8 + parts.reduce((size, part) => size + part.length, 0)), ascii(name), ...parts]);
const fullBox = (name, flags, ...parts) => box(name, u32(flags), ...parts);

// Write a single, fixed-rate AVC track. Explicit duration and sample offsets let Chromium seek each frame.
/** Wrap encoded samples in an MP4 with matching sample tables and an initial keyframe. */
function fixtureMp4({ description, samples, width, height }) {
  assert.ok(description && samples.length === 24 && samples[0].key);
  assert.ok(samples.every((sample, index) => sample.timestamp === Math.round(index * 1_000_000 / 12)));
  const data = samples.map(sample => Buffer.from(sample.data, "base64"));
  const keys = samples.flatMap((sample, index) => sample.key ? [index + 1] : []);
  const scale = 12_000;
  const frameTicks = scale / 12;
  const duration = samples.length * frameTicks;
  const unity = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const ftyp = box("ftyp", ascii("isom"), u32(512), ascii("isomiso2avc1mp41"));
  const avc = box("avc1", Buffer.alloc(6), u16(1), Buffer.alloc(16), u16(width, height),
    u32(0x480000, 0x480000, 0), u16(1), Buffer.alloc(32), u16(24, 0xffff),
    box("avcC", Buffer.from(description, "base64")));
  const table = box("stbl",
    fullBox("stsd", 0, u32(1), avc),
    fullBox("stts", 0, u32(1, data.length, frameTicks)),
    fullBox("stsc", 0, u32(1, 1, data.length, 1)),
    fullBox("stsz", 0, u32(0, data.length, ...data.map(sample => sample.length))),
    fullBox("stco", 0, u32(1, ftyp.length + 8)),
    fullBox("stss", 0, u32(keys.length, ...keys)));
  const media = box("mdia",
    fullBox("mdhd", 0, u32(0, 0, scale, duration), u16(0x55c4, 0)),
    fullBox("hdlr", 0, u32(0), ascii("vide"), Buffer.alloc(12), ascii("Video\0")),
    box("minf", fullBox("vmhd", 1, Buffer.alloc(8)),
      box("dinf", fullBox("dref", 0, u32(1), fullBox("url ", 1))), table));
  const track = box("trak", fullBox("tkhd", 7, u32(0, 0, 1, 0, duration), Buffer.alloc(16),
    unity, u32(width * 0x10000, height * 0x10000)), media);
  const movie = box("moov", fullBox("mvhd", 0, u32(0, 0, scale, duration, 0x10000), u16(0x100, 0),
    Buffer.alloc(8), unity, Buffer.alloc(24), u32(2)), track);
  return Buffer.concat([ftyp, box("mdat", ...data), movie]);
}

/** Generate a small MP4 in headless Chromium for the production upload test. */
export async function makeFixture(browser, origin, output) {
  await withBrowser(browser, async devtools => {
    const { targetId } = await devtools.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: true });
    const page = pageFor(devtools, sessionId);
    await page.send("Page.navigate", { url: `${origin}/` });
    await page.send("Page.bringToFront");
    await waitFor("fixture page", () => page.evaluate(expected => location.origin === expected &&
      document.readyState === "complete", origin));
    const encoded = await page.evaluate(encodeFixture);
    assert.ok(encoded, "MP4 fixture generation did not complete");
    await writeFile(output, fixtureMp4(encoded));
  }, { args: ["--headless=new"] });
}

/** Compare exact synthetic review results in Chromium and Node for every supplied request. */
export async function checkRuntimeParity(browser, cases) {
  const { build } = await import("vite");
  const result = await build({
    configFile: false, logLevel: "silent", resolve: { tsconfigPaths: true },
    build: { write: false, minify: false,
      lib: { entry: "src/lib/benchmark/parity.ts", name: "KinemaParity", formats: ["iife"] } },
  });
  const [bundle] = Array.isArray(result) ? result : [result];
  const script = bundle.output.find(chunk => chunk.type === "chunk").code;
  return withBenchmarkModules(async load => {
    const parity = await load("parity");
    await withBrowser(browser, async devtools => {
      const { targetId } = await devtools.send("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: true });
      const page = pageFor(devtools, sessionId);
      await page.send("Runtime.evaluate", { expression: script });
      for (const { entry, pose } of cases) {
        const chrome = await page.evaluate((request, payload) => globalThis.KinemaParity.replayParityCase(request, payload), entry, pose);
        const check = parity.compareParity(chrome, parity.replayParityCase(entry, pose));
        assert.equal(check.status, "match", `Runtime parity failed for ${entry.clipId}/${entry.requestedProtocol}.`);
      }
    }, { args: ["--headless=new"] });
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    "base-url": { type: "string", default: "http://127.0.0.1:3000" }, browser: { type: "string" },
  } });
  const origin = await productionOrigin(values["base-url"]);
  const browser = await findBrowser(values.browser);
  let synthetic;
  await withBenchmarkModules(async load => {
    const { syntheticBenchmarkCases } = await load("synthetic");
    const { protocols } = await load("/src/lib/pose/protocols.ts");
    synthetic = syntheticBenchmarkCases().map(({ entry, pose }) => ({
      entry, pose: { ...pose, clip: { ...pose.clip, requestedView: protocols[entry.requestedProtocol].requestedView } },
    }));
  });
  await withBenchmarkModules(async load => {
    const { frontReviewFixture, frontSquatOffsets, obscure } = await load("/src/lib/biomechanics/__tests__/fixtures.ts");
    const { evaluatePoseQuality } = await load("/src/lib/pose/quality.ts");
    const { buildPoseExport } = await load("exportPose");
    const clip = frontReviewFixture();
    const missing = frontSquatOffsets({ knee: () => 15 });
    obscure(missing, [25], 0, 15);
    for (const sample of [clip, missing]) {
      synthetic.push({ entry: synthetic[0].entry, pose: buildPoseExport(sample, evaluatePoseQuality(sample)) });
    }
  });
  await checkRuntimeParity(browser, synthetic);
  console.log(`Passed exact Chromium/Node parity for ${synthetic.length} synthetic requests.`);
  const temp = await realpath(tmpdir());
  const root = await mkdtemp(join(temp, "kinema-batch-smoke-"));
  try {
    const manifest = join(root, "annotations.v1.json");
    const raw = join(root, "dev", "raw");
    const mp4 = join(root, "dev", "mp4");
    const logPath = join(root, "browser.json");
    const clipId = "SYN_BATCH_01";
    await Promise.all([mkdir(raw, { recursive: true }), mkdir(mp4, { recursive: true })]);
    await writeFile(join(raw, `${clipId}.MOV`), "Unreadable raw fixture. The smoke must use the preferred MP4.");
    await makeFixture(browser, origin, join(mp4, `${clipId}.mp4`));
    await writeFile(manifest, JSON.stringify({ schemaVersion: "annotations.v1", cases: [{
      clipId, split: "development", caseRole: "primary", requestedProtocol: "squat-front", posePath: "dev/poses/smoke.json",
      expectedEffectiveProtocol: null, expectedViewStatus: null, completeRepCount: null, reps: null, tags: [],
    }] }));
    const args = ["scripts/batch-extract.mjs", "--manifest", manifest, "--video-root", root,
      "--out-log", logPath, "--prefer-mp4", "--browser", browser, "--parity"];
    const options = { windowsHide: true, timeout: 180_000 };
    try {
      const result = await run(process.execPath, [...args, "--base-url", origin], options);
      process.stdout.write(result.stdout);
    } catch (error) {
      const log = JSON.parse(await readFile(logPath, "utf8").catch(() => "{}"));
      const row = log.attempts?.at(-1);
      throw new Error(`Batch smoke failed at ${row?.stage ?? "preflight"}. ${row?.error ?? ""} ${error.stderr?.trim() ?? ""}`);
    }
    const [pose, log, parity, markdown, parityMarkdown] = await Promise.all([
      readFile(join(root, "dev", "poses", "smoke.json"), "utf8").then(JSON.parse),
      readFile(logPath, "utf8").then(JSON.parse),
      readFile(join(root, "browser.parity.json"), "utf8").then(JSON.parse),
      readFile(join(root, "browser.md"), "utf8"),
      readFile(join(root, "browser.parity.md"), "utf8"),
    ]);
    assert.equal(pose.schemaVersion, "kinema.pose.v1");
    assert.ok(pose.frames.length > 0);
    assert.equal(log.attempts.length, 1);
    assert.equal(log.attempts[0].status, "completed");
    assert.equal(log.attempts[0].source, "mp4");
    assert.equal(log.attempts[0].snapshot.configVersion, "8.6");
    assert.equal(log.attempts[0].snapshot.rulesVersion, "8.6");
    const { snapshot } = log.attempts[0];
    assert.ok(["left", "right", "none"].includes(snapshot.measuredSide));
    assert.ok(["left", "right", "unknown"].includes(snapshot.facingDirection));
    assert.ok(["left", "right", "none", "bilateral"].includes(snapshot.trackingSource));
    assert.ok(["usable", "caution", "unusable"].includes(snapshot.movementQuality.trackingQualityClass));
    assert.ok(["assessed", "partial", "unable_to_assess"].includes(snapshot.analysisStatus));
    assert.ok(Array.isArray(snapshot.analysisReasons));
    assert.ok(log.attempts[0].rendered.quality && log.attempts[0].inference.requestedSamples > 0);
    assert.ok(["GPU", "CPU"].includes(log.attempts[0].inference.delegate) && log.attempts[0].inference.inferenceMs > 0);
    assert.equal(parity.comparable, 1);
    assert.equal(parity.matching, 1);
    assert.equal(parity.missing, 0);
    assert.ok(markdown.includes(clipId) && parityMarkdown.includes("1/1 comparable pairs matched"));
    assert.ok(!JSON.stringify(log).includes(root));
    console.log("Passed production upload, real inference, exact browser snapshot, download, logs, and automatic parity.");

    const standalone = join(root, "standalone.json");
    await run(process.execPath, ["scripts/parity.mjs", "--manifest", manifest, "--browser-log", logPath,
      "--out-report", standalone], options);
    const replay = JSON.parse(await readFile(standalone, "utf8"));
    assert.deepEqual(replay, parity);
    console.log("Passed standalone parity.");

    await run(process.execPath, [...args, "--skip-existing", "--base-url", "http://127.0.0.1:1"], options);
    const resumed = JSON.parse(await readFile(logPath, "utf8"));
    assert.deepEqual(resumed, log);
    console.log("Passed resume with no browser available.");
  } finally {
    const actual = await realpath(root);
    assert.equal(relative(root, actual), "");
    assert.equal(relative(temp, join(actual, "..")), "");
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

if (isMain(import.meta.url)) {
  try {
    await main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
