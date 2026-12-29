/** Serves Axivley's manual reference workspace on loopback without exposing pose predictions. */

import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { atomicWrite, digest, fileInfo, isMain, jsonText, readJson, readManifest, rootedPath, runCli, splitDir,
  subpath, videoExtension } from "./benchmark-files.mjs";
import { withNativeBenchmarkModules } from "./benchmark-native.mjs";
import { labelerPage } from "./blind-labeler-page.mjs";

const host = "127.0.0.1";
const maxBody = 256 * 1024;
const idPattern = "[A-Z0-9][A-Z0-9_-]{0,63}";
const clipRoute = new RegExp(`^/api/(video|protocol)/(${idPattern})$`, "u");
const allowedViews = ["front", "side", "oblique", "back"];
const saveFields = ["revision", "clipId", "completeRepCount", "reps", "actualView", "notes", "partials",
  "reviewed", "referenceQualityClass", "expectedViewStatus"];

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(ok, message, status = 400) {
  if (!ok) throw new RequestError(status, message);
}

function reply(response, status, body, headers = {}) {
  response.writeHead(status, headers);
  response.end(body);
}

function json(response, value, status = 200) {
  reply(response, status, JSON.stringify(value), { "Content-Type": "application/json; charset=utf-8" });
}

async function bodyJson(request, origin) {
  check(request.headers.origin === origin, "Use the local labeler page to save.", 403);
  check(request.headers["content-type"]?.split(";")[0] === "application/json", "Expected a JSON request.", 415);
  check(Number(request.headers["content-length"] ?? 0) <= maxBody, "Save exceeds the size limit.", 413);
  let size = 0;
  const chunks = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) {
      request.resume();
      check(false, "Save exceeds the size limit.", 413);
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    check(value && typeof value === "object" && !Array.isArray(value), "Expected a JSON object.");
    return value;
  } catch {
    throw new RequestError(400, "Expected a JSON object.");
  }
}

async function regularFile(path, { optional = false } = {}) {
  const info = await fileInfo(path);
  check(optional && !info || info?.isFile() && info.nlink === 1, "Expected an unredirected regular file.");
  return info;
}

async function selectVideo(root, entry, preferMp4) {
  const split = splitDir(entry.split);
  if (preferMp4) {
    const alternate = await rootedPath(root, `${split}/mp4/${entry.clipId}.mp4`);
    if (await regularFile(alternate, { optional: true })) return alternate;
  }
  const dir = await rootedPath(root, `${split}/raw`);
  const matches = (await readdir(dir)).filter(name => videoExtension(name) && name.slice(0, -4) === entry.clipId);
  check(matches.length === 1, "Expected one matching raw video.", matches.length ? 409 : 404);
  return rootedPath(root, `${split}/raw/${matches[0]}`);
}

/**
 * Resolve a single inclusive byte range, including suffix requests. Return null for an invalid
 * range.
 */
function byteRange(header, size) {
  if (!header) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/u.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start <= end ? { start, end, partial: true } : null;
}

async function sendVideo(request, response, root, entry, preferMp4) {
  let path, info;
  try {
    path = await selectVideo(root, entry, preferMp4);
    info = await regularFile(path);
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(error.code === "ENOENT" ? 404 : 403, "Video is missing or outside the allowed video directory.");
  }
  check(info.size > 0, "The video is empty.", 404);
  const headers = { "Accept-Ranges": "bytes", "Content-Type": videoExtension(path) === "mov" ? "video/quicktime" : "video/mp4" };
  const range = byteRange(request.headers.range, info.size);
  if (!range) return reply(response, 416, "", { ...headers, "Content-Range": `bytes */${info.size}` });
  const { start, end, partial } = range;
  headers["Content-Length"] = end - start + 1;
  if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  if (request.method === "HEAD") return reply(response, partial ? 206 : 200, null, headers);
  const stream = createReadStream(path, { start, end });
  stream.on("error", () => response.headersSent ? response.destroy() : json(response, { error: "Could not open video." }, 404));
  response.on("close", () => stream.destroy());
  stream.once("open", () => {
    response.writeHead(partial ? 206 : 200, headers);
    stream.pipe(response);
  });
}

/** Guard a label write with an exclusive file lock and release it even if the update fails. */
async function locked(path, run) {
  const lock = `${path}.labeler-lock`;
  const handle = await open(lock, "wx").catch(error => {
    if (error.code === "EEXIST") throw new RequestError(409, "Another labeler write is in progress.");
    throw error;
  });
  try {
    return await run();
  } finally {
    await handle.close();
    await rm(lock, { force: true });
  }
}

const movementFor = entry => entry.requestedProtocol.startsWith("squat-") ? "squat" : "arm-raise";
const validTime = value => Number.isSafeInteger(value) && value >= 0;
const fileStamp = info => info && `${info.dev}/${info.ino}/${info.size}/${info.mtimeMs}/${info.ctimeMs}`;

/** Derive the expected protocol from the actual camera view and the requested movement. */
function expectedReference(entry, actualView, status, expectedViewFor) {
  if (status === null) return { expectedViewStatus: null, expectedEffectiveProtocol: null };
  if (!actualView) {
    check(status === "uncertain" || status === "conflict", "Set the actual view before choosing a view match.");
    return { expectedViewStatus: status, expectedEffectiveProtocol: null };
  }
  const expected = expectedViewFor(entry.requestedProtocol, actualView);
  check(status === expected.status, "The expected status conflicts with the actual view and requested protocol.");
  return { expectedViewStatus: status, expectedEffectiveProtocol: expected.effective };
}

/**
 * Validate reference fields and integer event times in milliseconds. Reconcile expected views with
 * the actual camera angle.
 */
function annotationPatch(entry, body, expectedViewFor) {
  const { completeRepCount, reps, actualView, notes, partials, reviewed } = body;
  check(Object.keys(body).every(key => saveFields.includes(key)) &&
    (completeRepCount === null || validTime(completeRepCount)) && (reps === null || Array.isArray(reps)) &&
    (actualView === null || allowedViews.includes(actualView)) && typeof notes === "string" && notes.length <= 8000 &&
    Array.isArray(partials) && partials.length <= 500 && partials.every(validTime) && typeof reviewed === "boolean",
  "Invalid reference labels.");
  check(reps === null || reps.every(rep => rep && typeof rep === "object" && Object.keys(rep).length === 3 &&
    ["startMs", "peakOrBottomMs", "endMs"].every(key => validTime(rep[key]))), "Invalid event times.");
  const result = { ...entry, completeRepCount, reps, actualView: actualView ?? undefined,
    blindLabeler: { notes, partials, reviewed } };
  if (Object.hasOwn(body, "expectedViewStatus")) {
    Object.assign(result, expectedReference(entry, actualView, body.expectedViewStatus, expectedViewFor));
  } else if ((entry.actualView ?? null) !== actualView) {
    Object.assign(result, { expectedViewStatus: null, expectedEffectiveProtocol: null });
  }
  if (Object.hasOwn(body, "referenceQualityClass")) {
    check([null, "usable", "caution", "unusable"].includes(body.referenceQualityClass), "Invalid tracking quality.");
    result.referenceQualityClass = body.referenceQualityClass ?? undefined;
    if (body.referenceQualityClass !== null) delete result.referenceQualityEligible;
  }
  return result;
}

function clipStatus(entry, canDigitize) {
  const flags = entry.blindLabeler;
  const completed = typeof flags?.reviewed === "boolean" ? flags.reviewed :
    entry.completeRepCount != null || entry.reps != null || entry.expectedViewStatus != null || entry.referenceQualityClass != null;
  return { clipId: entry.clipId, movement: movementFor(entry), actualView: entry.actualView ?? null, split: entry.split,
    nominalFps: entry.captureProvenance?.nominalFps ?? null, completeRepCount: entry.completeRepCount ?? null,
    reps: entry.reps ?? null, state: completed ? "annotated" : "pending", canDigitize,
    notes: typeof flags?.notes === "string" ? flags.notes : "",
    partials: Array.isArray(flags?.partials) ? flags.partials.filter(validTime) : [] };
}

function selectionOf(cases, selected) {
  const primary = new Map();
  for (const entry of cases) {
    if (entry.caseRole === "primary" || (!primary.has(entry.clipId) && entry.caseRole !== "cross-view")) primary.set(entry.clipId, entry);
  }
  return new Map([...primary].filter(([, entry]) => selected.includes(entry.split)));
}

function validate(value, parse, message) {
  try {
    return parse(value);
  } catch {
    throw new RequestError(400, message);
  }
}

function reservedOutput(path, manifest, cases) {
  const target = path.toLowerCase();
  const reserved = cases.flatMap(entry => {
    if (!entry.posePath) return [];
    const pose = resolve(dirname(manifest), entry.posePath.replaceAll("\\", "/"));
    return [pose, pose.replace(/\.json$/iu, `.${entry.requestedProtocol}.json`)];
  });
  return [manifest, ...reserved].some(input => input.toLowerCase() === target) ||
    /(^|[\\/])(?:poses|reports)([\\/]|$)/iu.test(subpath(dirname(manifest), path));
}

async function digitizeState(output, path, entries, cases, schema) {
  if (!output) return null;
  const target = await rootedPath(dirname(path), subpath(dirname(path), resolve(output)));
  check(/\.json$/iu.test(target) && !reservedOutput(target, path, cases), "Choose a separate digitization JSON under the manifest directory.");
  const fallback = new Set(cases.filter(entry => entry.split === "held-out").map(entry => entry.clipId)).size === 24;
  const planned = schema.digitizationClips(fallback).filter(id => entries.has(id));
  check(planned.length > 0, "Digitization requires the preselected held-out clips.");
  const info = await regularFile(target, { optional: true });
  const expected = new Map(planned.map(id => [id, entries.get(id)]));
  function validateSelection(input) {
    const value = validate(input, schema.parseDigitization, "Expected a valid kinema.digitize.v1 file.");
    check(value.clips.length === expected.size && value.clips.every(clip => expected.has(clip.clipId) &&
      clip.movement === movementFor(expected.get(clip.clipId))), "Digitization does not match the selected clips.");
    return value;
  }
  let data;
  if (info) {
    check(info.size <= maxBody, "Digitization file exceeds the size limit.");
    const input = await readJson(target).catch(() => { throw new RequestError(400, "Expected a valid kinema.digitize.v1 file."); });
    data = validateSelection(input.value);
  } else {
    data = { schemaVersion: "kinema.digitize.v1", clips: planned.map(id => ({
      clipId: id, movement: movementFor(entries.get(id)), actualView: entries.get(id).actualView ?? "unknown",
      measuredSide: null, facingDirection: null, frames: schema.keyframes.map(label => ({ label, status: "pending" })),
    })) };
  }
  return { target, data, stamp: fileStamp(info), validateSelection, ids: planned };
}

async function prepare(values, load) {
  const path = resolve(values.manifest);
  await rootedPath(dirname(path), subpath(dirname(path), path));
  await regularFile(path);
  const [{ manifest, digest: revision }, raw, { parseAnnotationManifest, expectedViewFor, normalizeBenchmarkSplit }, schema] = await Promise.all([
    readManifest(path, load), readJson(path), load("manifest"), load("digitize-reference"),
  ]);
  check(revision === digest(raw.bytes), "The manifest changed during startup.");
  validate(raw.value, parseAnnotationManifest, "Expected a valid annotations.v1 manifest.");
  const splits = values.splits.split(",").map(normalizeBenchmarkSplit);
  check(new Set(splits).size === splits.length && splits.every(Boolean) &&
    (!splits.includes("held-out") || splits.length === 1), "Select development and/or tuning, or held-out alone.");
  const entries = selectionOf(manifest.cases, splits);
  check(entries.size, "No clips match the selected splits.");
  const digitize = await digitizeState(values["digitize-out"], path, entries, manifest.cases, schema);
  return { path, revision, entries, digitize, schema, parseAnnotationManifest, expectedViewFor };
}

/** Check the revision under lock before updating reference labels and related requests. */
async function saveAnnotations(state, entry, body) {
  return locked(state.path, async () => {
    check(body.revision === state.revision, "Labels changed. Reload the page before saving.", 409);
    await regularFile(await rootedPath(dirname(state.path), subpath(dirname(state.path), state.path)));
    const current = await readJson(state.path);
    check(digest(current.bytes) === state.revision, "The manifest changed on disk. Restart the labeler.", 409);
    const match = row => row.clipId === entry.clipId && row.requestedProtocol === entry.requestedProtocol;
    const previous = current.value.cases.find(match);
    const change = annotationPatch(previous, body, state.expectedViewFor);
    const viewChanged = (previous.actualView ?? null) !== (change.actualView ?? null);
    const next = { ...current.value, cases: current.value.cases.map(row => {
      if (match(row)) return change;
      if (!viewChanged || row.clipId !== entry.clipId) return row;
      return { ...row, actualView: change.actualView, expectedViewStatus: null, expectedEffectiveProtocol: null };
    }) };
    validate(next, state.parseAnnotationManifest, "The manifest rejected these labels. Check view, count, and event order.");
    const bytes = jsonText(next);
    await atomicWrite(state.path, bytes);
    state.revision = digest(bytes);
    state.entries.set(entry.clipId, { ...change, split: entry.split });
    return { revision: state.revision, clip: clipStatus(state.entries.get(entry.clipId), Boolean(state.digitize?.ids.includes(entry.clipId))) };
  });
}

/**
 * Validate the current revision and manual keyframes before writing the separate landmark
 * reference file.
 */
async function saveDigitize(state, body) {
  const digitize = state.digitize;
  check(digitize, "Start with --digitize-out to save landmarks.", 404);
  return locked(digitize.target, async () => {
    check(body.revision === digitize.revision, "Digitization changed. Reload the page before saving.", 409);
    const target = await rootedPath(dirname(state.path), subpath(dirname(state.path), digitize.target));
    check(fileStamp(await regularFile(target, { optional: true })) === digitize.stamp,
      "The digitization file changed on disk. Restart the labeler.", 409);
    const clipboard = body.clip;
    check(clipboard && digitize.ids.includes(clipboard.clipId), "Choose a preselected digitization clip.");
    const active = state.entries.get(clipboard.clipId);
    check(clipboard.actualView === (active.actualView ?? "unknown"), "Save any actual-view correction in the clip labels first.");
    const next = digitize.validateSelection({ ...digitize.data, clips: digitize.data.clips.map(clip =>
      clip.clipId === clipboard.clipId ? clipboard : clip) });
    await atomicWrite(target, jsonText(next));
    digitize.stamp = fileStamp(await regularFile(target));
    digitize.data = next;
    digitize.revision = randomUUID();
    return { revision: digitize.revision };
  });
}

/** Restrict requests to the loopback origin and dispatch only supported labeling operations. */
function route(state, values, origin, request, response) {
  check(request.headers.host === new URL(origin).host && request.socket.localAddress === host,
    "Only the loopback labeler address is allowed.", 403);
  check(!request.headers.origin || request.headers.origin === origin, "Cross-origin requests are refused.", 403);
  const url = request.url;
  const method = request.method;
  if (method === "GET" && url === "/") {
    const nonce = randomUUID();
    return reply(response, 200, labelerPage(nonce), { "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; media-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'` });
  }
  if (method === "GET" && url === "/api/status") {
    const { digitize, schema } = state;
    return json(response, { revision: state.revision, clips: [...state.entries.values()].map(entry =>
      clipStatus(entry, Boolean(digitize?.ids.includes(entry.clipId)))), digitization: digitize ? {
      revision: digitize.revision, clips: digitize.data.clips, reasons: schema.unavailableReasons,
      names: Object.fromEntries(schema.movements.map(movement => [movement, schema.landmarkNames(movement)])),
    } : null });
  }
  const match = clipRoute.exec(url);
  if (match && (method === "GET" || method === "HEAD")) {
    const [, kind, id] = match;
    const entry = state.entries.get(id);
    check(entry, "Unknown clip.", 404);
    if (kind === "video") return sendVideo(request, response, values["video-root"], entry, values["prefer-mp4"]);
    if (method === "GET") return json(response, { requestedProtocol: entry.requestedProtocol, condition: entry.condition ?? null,
      expectedViewStatus: entry.expectedViewStatus, referenceQualityClass: entry.referenceQualityClass ?? null });
  }
  if (method === "POST" && (url === "/api/annotations" || url === "/api/digitization")) {
    return bodyJson(request, origin).then(async body => {
      if (url === "/api/digitization") return json(response, await saveDigitize(state, body));
      const entry = state.entries.get(body.clipId);
      check(entry, "Unknown clip.", 404);
      return json(response, await saveAnnotations(state, entry, body));
    });
  }
  return json(response, { error: "Unknown labeler endpoint." }, 404);
}

async function start(values) {
  const state = await withNativeBenchmarkModules(load => prepare(values, load));
  if (state.digitize) state.digitize.revision = randomUUID();
  let origin;
  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    try {
      await route(state, values, origin, request, response);
    } catch (error) {
      if (response.headersSent) return response.destroy();
      json(response, { error: error instanceof RequestError ? error.message : "Could not access the local benchmark input." },
        error instanceof RequestError ? error.status : 500);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(values.port, host, resolve);
  });
  origin = `http://${host}:${server.address().port}`;
  console.log(origin);
}

async function main() {
  try {
    const { values } = parseArgs({ options: {
      manifest: { type: "string" }, "video-root": { type: "string" }, "digitize-out": { type: "string" },
      splits: { type: "string", default: "development,tuning" }, port: { type: "string", default: "4173" },
      "prefer-mp4": { type: "boolean" },
    } });
    check(values.manifest && values["video-root"] && /^\d{1,5}$/u.test(values.port) && Number(values.port) <= 65535,
      "Use --manifest <path> --video-root <path> and optionally --port <number>.");
    const root = resolve(values["video-root"]);
    check((await fileInfo(root))?.isDirectory(), "Choose a real video root directory.");
    await start({ ...values, "video-root": root, port: Number(values.port) });
  } catch (error) {
    console.error(`Blind labeler: ${error instanceof RequestError ? error.message : "Check the local inputs and loopback port."}`);
    process.exitCode = 1;
  }
}

if (isMain(import.meta.url)) await runCli(main, "Blind labeler");
