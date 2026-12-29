/**
 * Checks Axivley's benchmark split enforcement, sealed inputs, unavailable cases and
 * counterfactual replay labels.
 */

// @vitest-environment node
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { copyFile, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { catalogCases } from "./catalog";
import { keyframes, type DigitizedClip } from "./digitize-reference";
import type { BenchmarkCase } from "./manifest";
import { replayParityCase } from "./parity";
import { syntheticBenchmarkCases } from "./synthetic";

const exec = promisify(execFile);
const options = { timeout: 30_000, windowsHide: true, maxBuffer: 2 ** 22 };
const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const json = (path: string, data: unknown) => writeFile(path, JSON.stringify(data));
const annotations = (cases: readonly unknown[]) => ({ schemaVersion: "annotations.v1", cases });
const key = (entry: { clipId: string; requestedProtocol: string }) => `${entry.clipId}/${entry.requestedProtocol}`;
let root: string, checkout: string, head: string;

function git(...args: string[]) {
  return exec("git", ["-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...args], { ...options, cwd: checkout });
}

function cli(name: string, args: string[], preload?: string) {
  const flags = preload ? ["--import", pathToFileURL(preload).href] : [];
  return exec(process.execPath, [...flags, `scripts/${name}.mjs`, ...args], { ...options, cwd: checkout });
}

beforeAll(async () => {
  root = await mkdtemp(join(await realpath(tmpdir()), "kinema-audit-"));
  checkout = join(root, "checkout");
  await mkdir(checkout);
  await Promise.all([
    ...["scripts", "src"].map(name => cp(name, join(checkout, name), { recursive: true })),
    ...["package.json", "tsconfig.json", ".gitignore"].map(name => copyFile(name, join(checkout, name))),
    symlink(resolve("node_modules"), join(checkout, "node_modules"), "junction"),
  ]);
  await git("init", "--quiet");
  await git("add", "--", ".");
  await git("-c", "user.name=Kinema Fixture", "-c", "user.email=fixture@example.invalid", "commit", "--quiet", "-m", "Fixture");
  head = (await git("rev-parse", "HEAD")).stdout.trim();
}, 45_000);

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

test("benchmark and tune validate catalog splits and known views before opening a pose", async () => {
  const dir = join(root, "validation");
  await mkdir(join(dir, "poses"), { recursive: true });
  await writeFile(join(dir, "poses", "sentinel.json"), "{}");
  const probe = join(dir, "probe.mjs");
  await writeFile(probe, `
    import fs from "node:fs";
    import { basename } from "node:path";
    import { syncBuiltinESMExports } from "node:module";
    const read = fs.promises.readFile;
    fs.promises.readFile = function (path, ...args) {
      if (basename(String(path)) === "sentinel.json") process.stderr.write("opened pose sentinel\\n");
      return read.call(this, path, ...args);
    };
    syncBuiltinESMExports();
  `);
  const manifest = join(dir, "manifest.json");
  const held = { ...catalogCases("held-out", true)[0], posePath: "poses/sentinel.json" };
  const dev = { ...catalogCases("dev-tuning")[0], posePath: held.posePath, actualView: "side",
    expectedViewStatus: "matched", expectedEffectiveProtocol: "squat-front" } satisfies BenchmarkCase;
  const invalid = [
    [{ ...held, split: "tuning" }, "conflicts with the catalog"],
    [{ ...held, split: undefined }, "explicit held-out split"],
    [dev, "Invalid annotation case 1"],
  ] as const;
  for (const [entry, reason] of invalid) {
    await json(manifest, annotations([entry]));
    await Promise.all(["benchmark", "tune"].map(async name => {
      const result = await cli(name, ["--manifest", manifest], probe).catch(error => error);
      expect(result).toMatchObject({ code: 1, stderr: expect.stringContaining(reason) });
      expect(result.stderr).not.toContain("opened pose sentinel");
    }));
  }
  await json(manifest, annotations([{ ...held, split: "held_out" }]));
  await expect(cli("benchmark", ["--manifest", manifest], probe)).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("Held-out cases require"),
  });
  await expect(cli("tune", ["--manifest", manifest], probe)).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("Held-out data is outside"),
  });
  await json(manifest, annotations([{ ...dev, posePath: null, expectedViewStatus: null, expectedEffectiveProtocol: null }]));
  await expect(cli("tune", ["--manifest", manifest], probe)).rejects.toMatchObject({
    code: 1, stdout: expect.stringContaining("0 / 0 cases"), stderr: expect.stringContaining("No eligible cases were compared"),
  });
}, 60_000);

function poseFor(entry: BenchmarkCase) {
  const source = syntheticBenchmarkCases()[entry.actualView === "side" ? 2 : 0].pose;
  const requestedView = entry.requestedProtocol.endsWith("-side") ? "side" : "front";
  return { ...source, clip: { ...source.clip, fileName: `${entry.clipId}.mp4`, requestedView } };
}

function reference(entry: BenchmarkCase): DigitizedClip {
  const { widthPx, heightPx } = poseFor(entry).clip;
  return { clipId: entry.clipId, movement: "squat", actualView: entry.actualView!,
    measuredSide: null, facingDirection: null, frames: keyframes.map((label, i) => ({
      label, status: "captured", timestampMs: i * 100, widthPx, heightPx, landmarks: {},
    })) };
}

async function heldOutFixture() {
  const input = join(root, "inputs");
  const held = join(input, "held-out");
  const manifest = join(held, "annotations.json"), digitize = join(held, "reference.json");
  const lock = join(held, "inputs.sha256"), log = join(held, "browser.json");
  const cases = catalogCases("held-out", true);
  const [first, , third, fourth, , , seventh, eighth] = cases;
  for (const entry of [first, third, fourth, seventh, eighth]) entry.completeRepCount = 3;
  const refusals = cases.slice(8, 14);
  for (const entry of refusals) entry.countEligible = false;
  const secondary = { ...first, caseRole: "cross-view", requestedProtocol: "squat-side",
    expectedViewStatus: "adapted", expectedEffectiveProtocol: "squat-front" } satisfies BenchmarkCase;
  cases.push(secondary);
  const digitization = { schemaVersion: "kinema.digitize.v1", clips: [first, fourth, seventh, eighth].map(reference) };
  await Promise.all(["raw", "poses"].map(name => mkdir(join(held, name), { recursive: true })));
  await Promise.all([json(manifest, annotations(cases)), json(digitize, digitization),
    ...cases.filter(entry => entry.caseRole === "primary").map(entry =>
      writeFile(join(held, "raw", `${entry.clipId}.MOV`), entry.clipId))]);
  const guard = ["--allow-held-out", "--verify-lock", lock, "--video-root", input];
  return { held, manifest, digitize, lock, log, cases, digitization, first, third, fourth, seventh, eighth, secondary, refusals, guard };
}

test("official scoring binds every request and digitization file to a final seal and retains unavailable rows", async () => {
  const fixture = await heldOutFixture();
  const { held, manifest, digitize, lock, log, cases, first, third, fourth, seventh, eighth, secondary, refusals, guard } = fixture;
  const countArgs = ["--manifest", manifest];
  const digitizeArgs = ["--manifest", manifest, "--digitize", digitize];
  await expect(cli("digitize-score", digitizeArgs)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Held-out cases require") });
  const build = `kinema-${head}-${"1".repeat(32)}`;
  const server = createServer((_request, response) => {
    response.setHeader("content-security-policy", "default-src 'self'");
    response.end(`<html data-dpl-id="${build}"></html>`);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected a loopback port.");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const lockArgs = ["--create", "--dir", held, "--manifest", manifest, "--out", lock];
  const stamp = join(checkout, "untracked-fixture.txt");
  try {
    await cli("lock-heldout", lockArgs);
    await expect(cli("benchmark", [...countArgs, ...guard])).rejects.toMatchObject({
      code: 1, stderr: expect.stringContaining("requires a final seal"),
    });
    await rm(lock);
    const finalArgs = [...lockArgs, "--final", "--base-url", baseUrl, "--digitize", digitize];
    await writeFile(stamp, "dirty fixture");
    await expect(cli("lock-heldout", finalArgs)).rejects.toMatchObject({
      code: 1, stderr: expect.stringContaining("clean Git checkout"),
    });
    await rm(stamp);
    expect((await cli("lock-heldout", finalArgs)).stdout).toContain("Sealed 26 held-out inputs");
  } finally {
    server.close();
    await once(server, "close");
  }
  const verify = ["--verify", "--dir", held, "--file", lock];
  expect((await cli("lock-heldout", verify)).stdout).toContain("Verified 26 held-out checksums");
  await writeFile(digitize, JSON.stringify(fixture.digitization, null, 2));
  await expect(cli("lock-heldout", verify)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("checksum mismatch") });
  await expect(cli("digitize-score", [...digitizeArgs, ...guard])).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("checksum mismatch"),
  });
  await json(digitize, fixture.digitization);
  await expect(cli("benchmark", [...countArgs, ...guard])).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("--browser-log"),
  });
  const copy = join(held, "alternate-reference.json");
  await copyFile(digitize, copy);
  await expect(cli("digitize-score", ["--manifest", manifest, "--digitize", copy, ...guard])).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("absent from the final seal"),
  });

  const posePath = (entry: BenchmarkCase) => join(held, "poses",
    entry === secondary ? `${entry.clipId}.${entry.requestedProtocol}.json` : `${entry.clipId}.json`);
  const refusalPose = (entry: BenchmarkCase) => {
    const pose = poseFor(entry);
    return { ...pose, frames: pose.frames.map(({ frameIndex, timestampMs }) => ({ frameIndex, timestampMs, detected: false, landmarks: [] })) };
  };
  const completed = await Promise.all([first, third, fourth, seventh, eighth, secondary, ...refusals].map(async entry => {
    const pose = refusals.includes(entry) ? refusalPose(entry) : poseFor(entry);
    await json(posePath(entry), pose);
    return { clipId: entry.clipId, requestedProtocol: entry.requestedProtocol, split: "held-out", movement: "squat",
      status: "completed", snapshot: replayParityCase(entry, pose), poseDigest: sha256(await readFile(posePath(entry))),
      commit: head, deployment: build, build: "2".repeat(64) };
  }));
  const refusalsById = new Map(refusals.map((entry, index) => [entry.clipId, index]));
  const attempts = completed.flatMap(row => {
    switch (refusalsById.get(row.clipId)) {
      case 1: return [{ ...row, status: "failed", stage: "snapshot" }];
      case 2: return [{ ...row, status: "skipped" }];
      case 3: return [];
      case 4: return [{ ...row, snapshot: {} }];
      case 5: return [{ ...row, snapshot: { ...row.snapshot, quality: { qualityStatus: "unusable" } } }];
      default: return [row];
    }
  });
  const browserLog = { formatVersion: 2, commit: head, deployment: build, sealDigest: sha256(await readFile(lock)),
    manifestDigest: sha256(await readFile(manifest)), selected: cases.map(key), attempts };
  const flags = [...guard, "--browser-log", log];
  await json(log, { ...browserLog, commit: "0".repeat(40) });
  await expect(cli("benchmark", [...countArgs, ...flags])).rejects.toMatchObject({
    code: 1, stderr: expect.stringContaining("does not match the final seal and deployment"),
  });
  await json(log, browserLog);
  const snapshot = completed[0].snapshot;
  const legacy = { ...snapshot, configVersion: "8.5", rulesVersion: "8.5", movementQuality: undefined,
    measuredSide: undefined, facingDirection: undefined, trackingSource: undefined, analysisStatus: undefined, analysisReasons: undefined,
    frontSquat: undefined, observations: snapshot.observations.map(item => ({ ...item, detail: undefined, cue: undefined })),
    summaryMetrics: snapshot.summaryMetrics.filter(metric => !["leftKneeNeutralAlignment", "rightKneeNeutralAlignment", "hipChangeAtOffsetPeak"].includes(metric.id)) };
  for (const [replacement, accepted] of [[legacy, true], [{ ...snapshot, measuredSide: undefined }, false], [{ ...snapshot, frontSquat: undefined }, false]] as const) {
    await json(log, { ...browserLog, attempts: attempts.map(row => key(row) === key(completed[0]) ? { ...row, snapshot: replacement } : row) });
    const output = await cli("benchmark", [...countArgs, ...flags]);
    expect(output.stdout.includes("Exact count matches 6/6")).toBe(accepted);
  }
  await json(log, browserLog);
  const valid = await cli("benchmark", [...countArgs, ...flags]);
  expect(valid.stdout).toMatch(/\| SQ_HO_01 \| cross-view \| squat-side \| squat-front \| adapted .* Browser attempt \|/u);
  expect(valid.stdout).toContain("Exact count matches 6/6");
  expect(valid.stdout).toContain("| Expected to withhold | 1/6 | 1/6 | 0/6 |");
  const logChecksum = sha256(await readFile(log));
  expect(valid.stdout).toContain(`Attempt-log SHA-256 ${logChecksum}`);
  const scored = await cli("digitize-score", [...digitizeArgs, ...flags]);
  expect(scored.stdout).toContain("12/12 frames captured across 4 planned clips. 12 aligned");
  expect(scored.stdout).toContain(`Attempt-log SHA-256 ${logChecksum}`);
  expect((await cli("lock-heldout", [...verify, "--browser-log", log])).stdout).toContain(`Attempt-log SHA-256 ${logChecksum}`);

  const fourthRow = completed.find(row => row.clipId === fourth.clipId)!;
  await json(log, { ...browserLog, attempts: [
    ...attempts.filter(row => row.clipId !== seventh.clipId).map(row => row.clipId === eighth.clipId
      ? { ...row, deployment: `kinema-${head}-${"3".repeat(32)}` } : row),
    { ...fourthRow, status: "failed", stage: "snapshot" },
  ] });
  expect(third.requestedProtocol).toBe(first.requestedProtocol);
  expect(replayParityCase(third, poseFor(third)).completeRepCount).toBe(3);
  expect(replayParityCase(first, poseFor(first)).completeRepCount).toBe(3);
  expect(poseFor(third).clip.movement).toBe(poseFor(first).clip.movement);
  await copyFile(posePath(third), posePath(first));
  const [counts, frames] = await Promise.all([
    cli("benchmark", [...countArgs, ...flags]), cli("digitize-score", [...digitizeArgs, ...flags]),
  ]);
  expect(counts.stdout).toContain("Exact count matches 2/6");
  expect(counts.stdout).toContain("Unavailable 4/6");
  expect(frames.stdout).toContain("12/12 frames captured across 4 planned clips. 0 aligned");
  expect(counts.stdout).toContain(`Attempt-log SHA-256 ${sha256(await readFile(log))}`);
  expect(counts.stdout).not.toContain(logChecksum);
  for (const reason of ["pose_digest_mismatch", "attempt_failed", "attempt_missing", "attempt_provenance_mismatch"]) {
    expect(counts.stdout).toContain(reason);
    expect(frames.stdout).toContain(reason);
  }
  for (const output of [valid.stdout, scored.stdout, counts.stdout, frames.stdout]) {
    expect(output).not.toContain(root);
    expect(output).not.toContain(basename(posePath(first)));
  }
  const swappedDigest = sha256(await readFile(posePath(first)));
  await json(log, { ...browserLog, attempts: attempts.map(row => key(row) === key(first)
    ? { ...row, poseDigest: swappedDigest } : row) });
  const identity = await cli("benchmark", [...countArgs, ...flags]);
  expect(identity.stdout).toContain("Input failed (pose_mismatch)");
}, 90_000);

test("exploratory reuse requires --counterfactual and is labeled separately from a secondary request export", async () => {
  const dir = join(root, "replay");
  await mkdir(dir);
  const manifest = join(dir, "manifest.json");
  const primary = { ...catalogCases("dev-tuning")[0], posePath: "pose.json" };
  const secondary = { ...primary, caseRole: "cross-view", requestedProtocol: "squat-side",
    expectedViewStatus: "adapted", expectedEffectiveProtocol: "squat-front" } satisfies BenchmarkCase;
  await json(manifest, annotations([primary, secondary]));
  await json(join(dir, "pose.json"), poseFor(primary));
  const args = ["--manifest", manifest];
  expect((await cli("benchmark", args)).stdout).toContain("Input failed (pose_missing)");
  expect((await cli("benchmark", [...args, "--counterfactual"])).stdout).toContain("Counterfactual replay");
  await json(join(dir, "pose.squat-side.json"), poseFor(secondary));
  const { stdout } = await cli("benchmark", [...args, "--counterfactual"]);
  expect(stdout).toMatch(/\| cross-view \| squat-side .* Request export \|/u);
  expect(stdout).not.toContain("Counterfactual replay");
}, 35_000);

test("validates expanded 8.6 snapshot fields and accepts null review context for other protocols", async () => {
  const snapshots = syntheticBenchmarkCases().map(({ entry, pose }) => replayParityCase(entry, {
    ...pose, clip: { ...pose.clip, requestedView: entry.requestedProtocol.endsWith("-side") ? "side" : "front" },
  }));
  const snapshot = snapshots[1];
  const invalid = [
    { ...snapshot, frontSquat: null },
    { ...snapshot, frontSquat: { ...snapshot.frontSquat, hip: null } },
    { ...snapshot, observations: [{ ...snapshot.observations[0], detail: undefined }] },
    { ...snapshot, observations: [{ ...snapshot.observations[0], cue: "" }] },
    { ...snapshot, frontSquat: { ...snapshot.frontSquat, knees: { ...snapshot.frontSquat!.knees,
      right: { ...snapshot.frontSquat!.knees.right, crossingReps: 0 } } } },
  ];
  const script = `
    import { attemptFailure } from "./scripts/attempt-log.mjs";
    const { snapshots, invalid } = JSON.parse((await import("node:fs")).readFileSync(process.argv[1], "utf8"));
    const entry = { clipId: "SYN", requestedProtocol: "squat-front" };
    const row = { ...entry, movement: "squat", status: "completed", build: "1".repeat(64), poseDigest: "2".repeat(64) };
    const check = snapshot => attemptFailure(entry, { ...row, snapshot }, {}) === null;
    console.log(JSON.stringify([snapshots.every(check), invalid.every(item => !check(item))]));
  `;
  const path = join(root, "snapshot-input.json");
  await json(path, { snapshots, invalid });
  const { stdout } = await exec(process.execPath, ["--input-type=module", "-e", script, path],
    { ...options, cwd: checkout });
  expect(JSON.parse(stdout)).toEqual([true, true]);
});
