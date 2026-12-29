/** Drives Axivley's production upload, analysis and pose download in isolated Chromium sessions. */

import { mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pageFor, waitFor } from "./browser-cdp.mjs";
import { digest, requireValue } from "./benchmark-files.mjs";

const clipSection = 'section[aria-labelledby="clip-title"]';
const navigationTimeout = 60_000;
const extractionTimeout = 10 * 60_000;

function clickText(section, label) {
  const button = [...document.querySelectorAll(`${section} button`)].find(item => item.textContent.trim() === label);
  if (!button || button.disabled) return false;
  button.click();
  return true;
}

function terminal(section) {
  if (document.querySelector("#diagnostics-title")) return { completed: true };
  const message = document.querySelector(`${section} [role="alert"]`)?.textContent ?? "";
  if (/decode|too long to open|no video frames|usable duration/iu.test(message)) return { error: "decode" };
  if (/pose model/iu.test(message)) return { error: "model" };
  return message ? { error: "inference" } : null;
}

/** Read displayed measurements and evidence from the page, including closed technical disclosures. */
function renderedResults() {
  const tracking = document.querySelector("#diagnostics-title")?.closest("section");
  const analysis = document.querySelector('section[aria-label="Movement analysis"]');
  const technical = document.querySelector('section[aria-label="Technical measurements"]');
  const assessment = document.querySelector("#assessment-title")?.closest("section");
  if (!tracking || !analysis || !technical || !assessment) return null;
  // Closed disclosures keep the technical readings in the DOM.
  const definitionRows = section => [...section.querySelectorAll("dl > div")].map(row => ({
    label: row.querySelector("dt")?.textContent.trim(),
    readings: [...row.querySelectorAll("dd")].map(item => item.textContent.trim()),
  }));
  return {
    quality: tracking.querySelector('[role="status"]')?.textContent.trim(),
    tracking: definitionRows(tracking),
    qualityMessages: [...tracking.querySelectorAll("ul li")].map(item => item.textContent.trim()),
    analysisStatuses: [...analysis.querySelectorAll('[role="status"]')].map(item => item.textContent.trim()),
    analysisDetails: [...technical.querySelectorAll('[aria-label="Analysis details"] li')].map(item => item.textContent.trim()),
    analysisLimitations: [...analysis.querySelectorAll('[aria-label="Measurement limitations"] li')].map(item => item.textContent.trim()),
    summary: analysis.querySelector("h2")?.parentElement.nextElementSibling?.innerText,
    measurements: [
      ...[...technical.querySelectorAll("table")].flatMap(table => {
        const columns = [...table.querySelectorAll("thead th")].slice(1);
        return [...table.querySelectorAll("tbody tr")].flatMap(row => {
          const label = row.querySelector("th").textContent.trim();
          const readings = [...row.querySelectorAll("td")].map(cell => cell.textContent.trim());
          return table.getAttribute("aria-label") === "Knee measurements"
            ? readings.map((value, index) => ({ label: columns[index].textContent + " " + label.toLowerCase(), readings: [value] }))
            : [{ label, readings }];
        });
      }),
      ...definitionRows(technical),
    ],
    events: [...document.querySelectorAll('section[aria-labelledby="reps-title"] [aria-label^="Jump to rep "]')].map(item => item.getAttribute("aria-label")),
    observations: [...assessment.querySelectorAll('[aria-label="Movement observations"] > li')].map(item => ({
      label: item.querySelector("h3")?.textContent.trim(),
      severity: item.querySelector("h3 + span")?.textContent.trim(),
    })),
  };
}

/**
 * Read exact values from the committed local review so rounded display text cannot affect parity
 * checks.
 */
function completedSnapshot() {
  const anchor = document.querySelector("#diagnostics-title");
  const key = anchor && Object.keys(anchor).find(name => name.startsWith("__reactFiber$"));
  // The production diagnostics belong to the completed review. Read its committed props without touching app state.
  for (let node = key && anchor[key]; node; node = node.return) {
    const session = node.memoizedProps?.session;
    if (session?.status !== "complete" || session.source !== "local") continue;
    const { result, quality, analysis, assessment } = session;
    const { qualityStatus, reasons, poseCoverageRatio, cropRiskRatio, maxGapMs } = quality;
    const { configVersion, viewCheck, countEligible, completeRepCount, reps, summaryMetrics } = analysis;
    return {
      snapshot: {
        configVersion, rulesVersion: assessment.rulesVersion,
        quality: { qualityStatus, reasons, poseCoverageRatio, cropRiskRatio, maxGapMs },
        measuredSide: analysis.measuredSide, facingDirection: analysis.facingDirection, trackingSource: analysis.trackingSource,
        movementQuality: analysis.movementQuality, analysisStatus: analysis.assessmentStatus, analysisReasons: analysis.reasons,
        viewCheck, countEligible, completeRepCount, partialRepCount: reps.filter(rep => rep.status === "partial").length,
        reps, summaryMetrics, assessmentStatus: assessment.status, frontSquat: assessment.frontSquat ?? null,
        observations: assessment.observations.map(({ id, title, detail, cue, severity, evidence, recurrence, jumpTarget }) => ({
          id, title, detail, cue, severity, evidence, recurrence: recurrence ?? [], jumpTarget: jumpTarget ?? null,
        })),
      },
      inference: {
        ...result.model, sampleFps: result.clip.sampleFps, requestedSamples: result.clip.sampledFrameCount,
        detectedSamples: result.frames.filter(frame => frame.detected).length,
        decodedSamples: result.timing?.observedMediaTimesS.filter(Number.isFinite).length ?? null,
        repeatedMediaTimeCount: result.timing?.repeatedMediaTimeCount ?? null,
      },
    };
  }
  return null;
}

/**
 * Restrict requests to local reads and flag storage writes or sockets. Wait for pending
 * interceptions before reporting the result.
 */
function guardRequests(devtools, sessionId, origin) {
  let violated = false;
  const pending = new Set();
  devtools.watch(sessionId, (method, params) => {
    if (method === "DOMStorage.domStorageItemAdded" || method === "DOMStorage.domStorageItemUpdated" ||
      method === "Network.webSocketCreated") violated = true;
    if (method !== "Fetch.requestPaused") return;
    const { requestId, request } = params;
    const url = new URL(request.url);
    const allowed = (url.protocol === "blob:" && url.origin === origin) ||
      (url.origin === origin && ["GET", "HEAD"].includes(request.method));
    violated ||= !allowed;
    const task = devtools.send(allowed ? "Fetch.continueRequest" : "Fetch.failRequest",
      allowed ? { requestId } : { requestId, errorReason: "BlockedByClient" }, sessionId);
    pending.add(task);
    task.catch(() => { violated = true; }).finally(() => pending.delete(task));
  });
  return async () => {
    await Promise.allSettled(pending);
    return !violated;
  };
}

const downloadGuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const retryDownload = new Set(["cdp_timeout", "no_start", "canceled", "incomplete", "unreadable"]);

async function downloadedBytes(directory, guid) {
  const files = await readdir(directory, { withFileTypes: true });
  const ready = files.filter(file => file.isFile() && downloadGuid.test(file.name) && (!guid || file.name === guid));
  if (ready.length !== 1) return null;
  return readFile(join(directory, ready[0].name));
}

/** Match a download to the requesting frame and wait for its completed file before reading bytes. */
async function downloadPose(devtools, page, context, directory, origin, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let download;
  let fileError = false;
  const { frameTree } = await page.send("Page.getFrameTree");
  const frameId = frameTree.frame.id;
  devtools.watch(undefined, (method, params) => {
    if (method === "Browser.downloadWillBegin" && params.frameId === frameId &&
      params.url.startsWith(`blob:${origin}/`) && downloadGuid.test(params.guid)) {
      download ??= { guid: params.guid, state: "inProgress" };
    }
    if (method === "Browser.downloadProgress" && download?.guid === params.guid) download.state = params.state;
  });
  try {
    await devtools.send("Browser.setDownloadBehavior", {
      behavior: "allowAndName", browserContextId: context, downloadPath: directory, eventsEnabled: true,
    });
    const clicked = await page.evaluate(clickText, 'section[aria-labelledby="diagnostics-title"]', "Export Timestamped JSON");
    if (clicked === false) return { reason: "missing_button" };
    if (clicked !== true) return { reason: "cdp_failure" };
    for (;;) {
      if (download?.state === "canceled") return { reason: "canceled" };
      // Chromium moves the transfer to its bare GUID only after finalizing the file.
      const bytes = await downloadedBytes(directory, download?.guid).catch(() => {
        fileError = true;
        return null;
      });
      if (bytes?.length) return { bytes };
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await delay(Math.min(80, remaining));
    }
    if (download?.state === "inProgress") {
      await devtools.send("Browser.cancelDownload", { guid: download.guid, browserContextId: context }).catch(() => {});
    }
    return { reason: download?.state === "completed" || fileError ? "unreadable" : download ? "incomplete" : "no_start" };
  } finally {
    devtools.unwatch(undefined);
  }
}

/** Retry transient download failures once in a fresh directory and preserve failure codes. */
export async function runPoseDownloads(devtools, page, context, directory, origin, privateRun, timeoutMs = 60_000) {
  const downloadFailures = [];
  for (let i = 0; i < 2; i++) {
    const attemptDir = await mkdtemp(join(directory, "attempt-"));
    const outcome = await downloadPose(devtools, page, context, attemptDir, origin, timeoutMs)
      .catch(error => ({ reason: / timed out\.$/u.test(error?.message) ? "cdp_timeout" : "cdp_failure" }));
    if (!await privateRun()) return { stage: "privacy", downloadFailures };
    if (outcome.bytes) return { bytes: outcome.bytes, downloadFailures };
    downloadFailures.push(outcome.reason);
    if (!retryDownload.has(outcome.reason)) break;
  }
  return { stage: "download", downloadFailures };
}

/**
 * Run a single production request with privacy checks and optional decoder diagnostics. Record
 * stage failures and dispose of the browser context and temporary files.
 */
export async function browserAttempt(devtools, origin, protocolUrl, request, video, publish, expectedDeployment, diagnostics = false) {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  let stage = "setup", context, sessionId, tempRoot, directory, rendered, snapshot, inference, build, deployment;
  let browserResultMs, downloadFailures;
  try {
    tempRoot = await realpath(tmpdir());
    directory = await mkdtemp(join(tempRoot, "kinema-download-"));
    ({ browserContextId: context } = await devtools.send("Target.createBrowserContext"));
    const { targetId } = await devtools.send("Target.createTarget", { url: "about:blank", browserContextId: context });
    ({ sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: true }));
    const page = pageFor(devtools, sessionId);
    const privateRun = guardRequests(devtools, sessionId, origin);
    await Promise.all(["Page.enable", "DOM.enable", "DOMStorage.enable", "Network.enable", "Fetch.enable"]
      .map(method => page.send(method)));
    stage = "navigation";
    if (diagnostics) {
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: "window.__kinemaBenchmarkDecoder = value => { window.__kinemaDecoderResult = value; };",
      });
    }
    await page.send("Page.navigate", { url: `${origin}${protocolUrl}` });
    await waitFor("requested protocol", () => page.evaluate((selector, requested) =>
      document.querySelector(selector)?.dataset.protocol === requested &&
      Boolean(document.querySelector(`${selector} input[type="file"]`)), clipSection, request).catch(error => {
      if (error.message === "Runtime.evaluate timed out.") return false;
      throw error;
    }), navigationTimeout);
    const assets = await page.evaluate(() => [...document.scripts].map(script => script.getAttribute("src"))
      .filter(src => src?.startsWith("/_next/static/")).sort());
    requireValue(assets?.length, "The production build did not expose its script assets.");
    if (expectedDeployment) {
      stage = "build";
      // Next's deployment attribute can disappear on hydration. Its script URLs retain the deployment ID.
      requireValue(assets.every(src => new URL(src, origin).searchParams.get("dpl") === expectedDeployment),
        "The browser opened a different production deployment.");
      deployment = expectedDeployment;
    }
    build = digest(JSON.stringify(assets));

    stage = "upload";
    const { root } = await page.send("DOM.getDocument");
    const { nodeId } = await page.send("DOM.querySelector", { nodeId: root.nodeId, selector: `${clipSection} input[type="file"]` });
    requireValue(nodeId, "The local video input is missing.");
    await page.send("DOM.setFileInputFiles", { nodeId, files: [video] });
    await waitFor("clip selection", () => page.evaluate(selector => {
      const section = document.querySelector(selector);
      return section?.querySelector('[role="alert"]') ? "error" :
        [...section?.querySelectorAll("button") ?? []].some(button => button.textContent === "Analyze video" && !button.disabled);
    }, clipSection)).then(result => requireValue(result === true, "The browser rejected the local file."));
    requireValue(await page.evaluate(clickText, clipSection, "Analyze video"), "The extraction button is missing.");
    stage = "inference";
    const result = await waitFor("pose extraction", () => page.evaluate(terminal, clipSection).catch(error => {
      // Native inference can keep the renderer busy beyond one CDP request timeout.
      if (error.message === "Runtime.evaluate timed out.") return null;
      throw error;
    }), extractionTimeout);
    browserResultMs = elapsed();
    if (result.error) {
      stage = result.error;
      throw new Error("Extraction failed.");
    }
    stage = "privacy";
    requireValue(await privateRun(), "Browser privacy check failed.");
    stage = "scrape";
    rendered = await page.evaluate(renderedResults);
    requireValue(rendered, "The browser result sections are missing.");
    const exact = await page.evaluate(completedSnapshot).catch(() => null);
    snapshot = exact?.snapshot;
    inference = exact?.inference;
    const decoderDiagnostics = diagnostics ? await page.evaluate(() => window.__kinemaDecoderResult) : undefined;
    requireValue(!diagnostics || decoderDiagnostics?.samples.length === inference?.requestedSamples,
      "Decoder diagnostics were unavailable.");
    stage = "download";
    const transfer = await runPoseDownloads(devtools, page, context, directory, origin, privateRun);
    downloadFailures = transfer.downloadFailures;
    if (!transfer.bytes) {
      stage = transfer.stage;
      throw new Error("Pose download failed.");
    }
    stage = "export";
    const poseDigest = await publish(transfer.bytes);
    return { status: snapshot ? "completed" : "failed", ...(snapshot ? {} : { stage: "snapshot" }),
      elapsedMs: elapsed(), browserResultMs, rendered, snapshot, inference, poseDigest, build, deployment,
      ...(decoderDiagnostics && { decoderDiagnostics }),
      ...(downloadFailures.length && { downloadFailures }) };
  } catch {
    return { status: "failed", stage, elapsedMs: elapsed(), browserResultMs, rendered, snapshot, inference, build, deployment,
      ...(downloadFailures?.length && { downloadFailures }) };
  } finally {
    if (sessionId) devtools.unwatch(sessionId);
    if (context) await devtools.send("Target.disposeBrowserContext", { browserContextId: context }).catch(() => {});
    if (directory) {
      const actual = await realpath(directory);
      requireValue(relative(directory, actual) === "" && relative(tempRoot, dirname(actual)) === "",
        "Temporary download directory resolved elsewhere.");
      await rm(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }
}
