/** Exercises Axivley's local reference labeler and checks its output against downstream tools. */

import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs, promisify } from "node:util";
import { makeFixture } from "./batch-extract-smoke.mjs";
import { isMain } from "./benchmark-files.mjs";
import { findBrowser, pageFor, productionOrigin, waitFor, withBrowser } from "./browser-cdp.mjs";
import { withNativeBenchmarkModules } from "./benchmark-native.mjs";

const run = promisify(execFile);
const fixtureNote = "Synthetic compatibility note";

async function withLabeler(root, manifest, flags, task) {
  const child = spawn(process.execPath, ["scripts/blind-labeler.mjs", "--manifest", manifest, "--video-root", root, "--port", "0", ...flags],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  const closed = once(child, "close");
  const lines = createInterface({ input: child.stdout });
  let stderr = "";
  child.stderr.setEncoding("utf8").on("data", value => { stderr += value; });
  try {
    const origin = await Promise.race([
      once(lines, "line").then(([line]) => line),
      closed.then(() => { throw new Error(stderr || "Labeler did not start."); }),
    ]);
    await task(origin);
    assert.equal(stderr, "");
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
  }
}

async function withPage(browser, origin, test) {
  await withBrowser(browser, async devtools => {
    const { targetId } = await devtools.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: true });
    const page = pageFor(devtools, sessionId);
    const outside = [], errors = [];
    devtools.watch(sessionId, (method, params) => {
      if (method === "Network.requestWillBeSent" && /^(https?|wss?):/iu.test(params.request.url) &&
        !params.request.url.startsWith(origin + "/")) outside.push(new URL(params.request.url).origin);
      if (method === "Runtime.exceptionThrown" || method === "Log.entryAdded" && params.entry.source === "security") {
        errors.push(params.entry?.text ?? method);
      }
    });
    await page.send("Network.enable");
    await page.send("Log.enable");
    await page.send("Runtime.enable");
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await page.send("Page.navigate", { url: origin + "/" });
    await page.send("Page.bringToFront");
    await waitFor("first presented frame", () => page.evaluate(() => document.querySelector("#clock")?.hasAttribute("data-ms")));
    await test(page);
    assert.deepEqual(outside, []);
    assert.deepEqual(errors, []);
  }, { args: ["--headless=new"] });
}

async function press(page, key, modifiers = 0) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key, modifiers });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, modifiers });
}

async function frameAt(page, timestampMs) {
  await waitFor(`frame at ${timestampMs} ms`, () => page.evaluate(ms =>
    Number(document.querySelector("#clock").dataset.ms) === ms && !document.querySelector("video").seeking, timestampMs));
}

async function markRep(page) {
  await press(page, " ");
  await waitFor("video plays", () => page.evaluate(() => !document.querySelector("video").paused));
  await press(page, " ");
  await waitFor("video pauses", () => page.evaluate(() => document.querySelector("video").paused));
  await page.evaluate(() => { document.querySelector("video").currentTime = 0.001; });
  await frameAt(page, 0);
  await press(page, "s");
  await press(page, "ArrowRight", 8);
  await frameAt(page, 417);
  await press(page, "b");
  await press(page, "ArrowRight");
  await frameAt(page, 500);
  await press(page, "e");
  await press(page, "p");
  await press(page, "Backspace");
  await press(page, "p");
  await page.evaluate(note => {
    document.querySelector("#count").value = "1";
    document.querySelector("#timed").checked = true;
    document.querySelector("#reviewed").checked = true;
    document.querySelector("#notes").value = note;
    document.querySelector("#save-references").click();
  }, fixtureNote);
  await waitFor("saved clip labels", () => page.evaluate(() => document.querySelector("#message").textContent === "Clip labels saved."));
}

async function digitizeOne(page) {
  await page.evaluate(() => {
    document.querySelector("#capture").click();
    const zoom = document.querySelector("#zoom");
    zoom.value = "175";
    zoom.dispatchEvent(new Event("input"));
    document.querySelector("canvas").scrollIntoView({ block: "start" });
  });
  const point = await page.evaluate(() => {
    const rect = document.querySelector("canvas").getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 4), y: Math.round(rect.top + rect.height / 4) };
  });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point });
  await page.evaluate(() => document.querySelector("#save-digitization").click());
  await waitFor("saved digitization", () => page.evaluate(() => document.querySelector("#message").textContent === "Digitization saved."));
}

/**
 * Build the extraction, benchmark and tuning checks for the saved fixture, including the expected
 * unavailable tuning result.
 */
export function compatibilityCommands(root, manifest, production, browser) {
  return [
    { script: "batch-extract", args: ["--video-root", root, "--out-log", join(root, "browser.json"),
      "--base-url", production, "--browser", browser, "--parity"], expected: "1/1 selected browser cases completed" },
    { script: "benchmark", args: [], expected: "Exact count matches" },
    { script: "tune", args: [], expected: "0 / 0 cases", unavailable: true },
  ].map(({ script, args, ...expectation }) => ({
    args: [`scripts/${script}.mjs`, "--manifest", manifest, ...args], ...expectation,
  }));
}

async function compatibility(root, manifest, production, browser) {
  for (const { args, expected, unavailable } of compatibilityCommands(root, manifest, production, browser)) {
    const result = await run(process.execPath, args, { windowsHide: true, timeout: 180_000 }).catch(error => {
      if (unavailable && error.code === 1 && error.stderr.trim() === "No eligible cases were compared.") return error;
      throw error;
    });
    if (unavailable) assert.equal(result.code, 1);
    else assert.equal(result.stderr, "", `${args[0]} emitted a warning or error`);
    assert.ok(result.stdout.includes(expected), `${args[0]} did not produce the expected report`);
    assert.ok(!result.stdout.includes(fixtureNote));
    console.log(`${args[0]} ${unavailable ? "reported zero eligible comparisons and exited 1." : "passed with the saved labeler manifest."}`);
  }
  for (const filename of ["browser.json", "browser.md", "browser.parity.json", "browser.parity.md"]) {
    assert.ok(!(await readFile(join(root, filename), "utf8")).includes(fixtureNote));
  }
}

async function checkViewReset(page) {
  await page.evaluate(() => document.querySelector("#reveal").click());
  await waitFor("revealed protocol", () => page.evaluate(() => !document.querySelector("#protocol").hidden));
  await page.evaluate(() => {
    document.querySelector("#expected").value = "matched";
    document.querySelector("#message").textContent = "";
    document.querySelector("#save-references").click();
  });
  await waitFor("saved view expectation", () => page.evaluate(() => document.querySelector("#message").textContent === "Clip labels saved."));
  const statuses = await page.evaluate(() => ["side", "front"].map(view => {
    const select = document.querySelector("#actual");
    select.value = view;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return document.querySelector("#expected").value;
  }));
  assert.deepEqual(statuses, ["", ""]);
  await page.evaluate(() => document.querySelector("#save-references").click());
  await waitFor("cleared view expectation", () => page.evaluate(() => document.querySelector("#message").textContent === "Clip labels saved."));
}

async function main() {
  const { values } = parseArgs({ options: {
    "base-url": { type: "string", default: "http://127.0.0.1:3000" }, browser: { type: "string" },
  } });
  const [browser, production] = await Promise.all([findBrowser(values.browser), productionOrigin(values["base-url"])]);
  const root = await mkdtemp(join(await realpath(tmpdir()), "kinema-blind-smoke-"));
  try {
    const [dev, held] = await withNativeBenchmarkModules(async load => {
      const { catalogCases } = await load("catalog");
      return [catalogCases("dev-tuning").slice(0, 1), catalogCases("held-out", true)];
    });
    dev[0].captureProvenance = { nominalFps: 12 };
    const path = join(root, "annotations.json");
    const video = join(root, "dev", "raw", dev[0].clipId + ".mp4");
    const heldManifest = join(root, "held-out", "annotations.json");
    const heldVideo = join(root, "held-out", "raw", held[0].clipId + ".mp4");
    const output = join(root, "held-out", "reference.json");
    await Promise.all([mkdir(join(root, "dev", "raw"), { recursive: true }), mkdir(join(root, "held-out", "raw"), { recursive: true })]);
    await Promise.all([writeFile(path, JSON.stringify({ schemaVersion: "annotations.v1", cases: dev })),
      writeFile(heldManifest, JSON.stringify({ schemaVersion: "annotations.v1", cases: held }))]);
    await withLabeler(root, path, [], async origin => {
      await makeFixture(browser, origin, video);
      await withPage(browser, origin, async page => {
        await markRep(page);
        await checkViewReset(page);
      });
    });
    const manifest = JSON.parse(await readFile(path, "utf8"));
    assert.deepEqual(manifest.cases[0].reps, [{ startMs: 0, peakOrBottomMs: 417, endMs: 500 }]);
    assert.deepEqual(manifest.cases[0].blindLabeler, { notes: fixtureNote, partials: [500], reviewed: true });
    assert.equal(manifest.cases[0].expectedViewStatus, null);
    assert.equal(manifest.cases[0].expectedEffectiveProtocol, null);
    console.log("Passed Chromium rep marking, playback, frame stepping, undo, label saving, and view expectation reset.");
    await copyFile(video, heldVideo);
    await withLabeler(root, heldManifest, ["--splits", "held-out", "--digitize-out", output], origin =>
      withPage(browser, origin, digitizeOne));
    const frame = JSON.parse(await readFile(output, "utf8")).clips[0].frames[0];
    assert.equal(frame.timestampMs, 0);
    assert.equal(frame.widthPx, 320);
    assert.equal(frame.heightPx, 240);
    assert.ok(Math.abs(frame.landmarks.left_shoulder.xPx - 80) < 1);
    assert.ok(Math.abs(frame.landmarks.left_shoulder.yPx - 60) < 1);
    console.log("Passed Chromium keyframe capture and zoomed landmark coordinate mapping.");
    await compatibility(root, path, production, browser);
  } finally {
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
