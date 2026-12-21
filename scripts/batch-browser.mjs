import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pageFor, waitFor } from "./browser-cdp.mjs";
import { digest, requireValue } from "./benchmark-files.mjs";

const clipSection = 'section[aria-labelledby="clip-title"]';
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

function renderedResults() {
  const tracking = document.querySelector("#diagnostics-title")?.closest("section");
  const analysis = document.querySelector("#analysis-title")?.closest("section");
  const assessment = document.querySelector("#assessment-title")?.closest("section");
  if (!tracking || !analysis || !assessment) return null;
  const definitionRows = section => [...section.querySelectorAll("dl > div")].map(row => ({
    label: row.querySelector("dt")?.textContent.trim(),
    readings: [...row.querySelectorAll("dd")].map(item => item.textContent.trim()),
  }));
  return {
    quality: tracking.querySelector('[role="status"]')?.textContent.trim(),
    tracking: definitionRows(tracking),
    qualityMessages: [...tracking.querySelectorAll("ul li")].map(item => item.textContent.trim()),
    analysisStatuses: [...analysis.querySelectorAll('[role="status"]')].map(item => item.textContent.trim()),
    analysisDetails: [...analysis.querySelectorAll('[aria-label="Analysis details"] li')].map(item => item.textContent.trim()),
    summary: analysis.querySelector("h2")?.parentElement.nextElementSibling?.innerText,
    measurements: definitionRows(analysis),
    events: [...document.querySelectorAll('#reps-title + table [aria-label^="Jump to rep"]')].map(item => item.getAttribute("aria-label")),
    observations: [...assessment.querySelectorAll('[aria-label="Movement observations"] > li')].map(item => ({
      label: item.querySelector("h3")?.textContent.trim(),
      severity: item.querySelector("h3 + span")?.textContent.trim(),
    })),
  };
}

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
        viewCheck, countEligible, completeRepCount, partialRepCount: reps.filter(rep => rep.status === "partial").length,
        reps, summaryMetrics, assessmentStatus: assessment.status,
        observations: assessment.observations.map(({ id, title, severity, evidence, recurrence, jumpTarget }) => ({
          id, title, severity, evidence, recurrence: recurrence ?? [], jumpTarget: jumpTarget ?? null,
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

async function downloadPose(devtools, page, context, directory) {
  let download;
  devtools.watch(undefined, (method, params) => {
    if (method === "Browser.downloadWillBegin") download = { guid: params.guid, state: "inProgress" };
    if (method === "Browser.downloadProgress" && download?.guid === params.guid) download.state = params.state;
  });
  try {
    await devtools.send("Browser.setDownloadBehavior", {
      behavior: "allowAndName", browserContextId: context, downloadPath: directory, eventsEnabled: true,
    });
    requireValue(await page.evaluate(clickText, 'section[aria-labelledby="diagnostics-title"]', "Export Timestamped JSON"),
      "The pose export button is missing.");
    await waitFor("pose download", () => download && download.state !== "inProgress");
    requireValue(download.state === "completed" && /^[a-f0-9-]+$/iu.test(download.guid), "The pose download did not complete.");
    return await readFile(join(directory, download.guid));
  } finally {
    devtools.unwatch(undefined);
  }
}

export async function browserAttempt(devtools, origin, protocolUrl, request, video, publish) {
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  let stage = "setup", context, sessionId, tempRoot, directory, rendered, snapshot, inference, build;
  let browserResultMs;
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
    await page.send("Page.navigate", { url: `${origin}${protocolUrl}` });
    await waitFor("requested protocol", () => page.evaluate((selector, requested) =>
      document.querySelector(`${selector} select`)?.value === requested &&
      Boolean(document.querySelector(`${selector} input[type="file"]`)), clipSection, request));
    const assets = await page.evaluate(() => [...document.scripts].map(script => script.getAttribute("src"))
      .filter(src => src?.startsWith("/_next/static/")).sort());
    requireValue(assets?.length, "The production build did not expose its script assets.");
    build = digest(JSON.stringify(assets));

    stage = "upload";
    const { root } = await page.send("DOM.getDocument");
    const { nodeId } = await page.send("DOM.querySelector", { nodeId: root.nodeId, selector: `${clipSection} input[type="file"]` });
    requireValue(nodeId, "The local video input is missing.");
    await page.send("DOM.setFileInputFiles", { nodeId, files: [video] });
    await waitFor("clip selection", () => page.evaluate(selector => {
      const section = document.querySelector(selector);
      return section?.querySelector('[role="alert"]') ? "error" :
        [...section?.querySelectorAll("button") ?? []].some(button => button.textContent === "Extract pose" && !button.disabled);
    }, clipSection)).then(result => requireValue(result === true, "The browser rejected the local file."));
    requireValue(await page.evaluate(clickText, clipSection, "Extract pose"), "The extraction button is missing.");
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
    stage = "download";
    const bytes = await downloadPose(devtools, page, context, directory);
    stage = "privacy";
    requireValue(await privateRun(), "Browser privacy check failed.");
    stage = "export";
    const poseDigest = await publish(bytes);
    return { status: snapshot ? "completed" : "failed", ...(snapshot ? {} : { stage: "snapshot" }),
      elapsedMs: elapsed(), browserResultMs, rendered, snapshot, inference, poseDigest, build };
  } catch {
    return { status: "failed", stage, elapsedMs: elapsed(), browserResultMs, rendered, snapshot, inference, build };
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
