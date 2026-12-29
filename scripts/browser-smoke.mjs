/**
 * Checks Axivley's production navigation, examples, printing and privacy across mobile and desktop
 * layouts.
 */

import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { findBrowser, pageFor as cdpPage, productionOrigin, waitFor, withBrowser } from "./browser-cdp.mjs";

const viewports = [{ width: 375, height: 812, mobile: true }, { width: 1440, height: 960, mobile: false }];
const note = "KinemaSmokeNote-4A91";
const printPreviewUrl = "chrome://print/";
const keys = { Enter: 13, Tab: 9, ArrowDown: 40, ArrowRight: 39, Home: 36, " ": 32 };

function pageFor(devtools, session) {
  const { send, evaluate } = cdpPage(devtools, session);
  async function key(key) {
    const code = key === " " ? "Space" : key;
    const options = { key, code, windowsVirtualKeyCode: keys[key], nativeVirtualKeyCode: keys[key] };
    const text = key === "Enter" ? "\r" : key === " " ? " " : undefined;
    await send("Input.dispatchKeyEvent", { ...options, text, type: "keyDown" });
    await send("Input.dispatchKeyEvent", { ...options, type: "keyUp" });
  }
  async function focus(selector, name) {
    await waitFor(name ?? selector, () => evaluate((query, label) => {
      const element = Array.from(document.querySelectorAll(query)).find(item => item.getClientRects().length &&
        !item.disabled && (!label || item.textContent.trim() === label || item.getAttribute("aria-label") === label ||
          Array.from(item.labels ?? []).some(associated => associated.textContent.trim() === label)));
      if (!element) return false;
      element.focus();
      return document.activeElement === element;
    }, selector, name ?? null));
  }
  const press = async (selector, name, keyName = "Enter") => { await focus(selector, name); await key(keyName); };
  const click = (selector, name) => waitFor(name, () => evaluate((query, label) => {
    const item = Array.from(document.querySelectorAll(query)).find(element => element.getClientRects().length &&
      !element.disabled && element.textContent.trim() === label);
    if (!item) return false;
    item.click();
    return true;
  }, selector, name));
  const see = (description, selector, value) => waitFor(description, () => evaluate((query, text) =>
    Array.from(document.querySelectorAll(query)).some(item => item.getClientRects().length &&
      (!text || item.textContent.includes(text))), selector, value ?? null));
  return { send, evaluate, key, focus, press, click, see };
}

/**
 * Track network, storage, console and policy failures while blocking unexpected requests and
 * symptom note leaks.
 */
function monitor(devtools, session, origin) {
  const counts = { requests: 0, thirdParty: 0, leaks: 0, consoleErrors: 0, hydrationWarnings: 0,
    pageErrors: 0, cspViolations: 0, httpErrors: 0, requestFailures: 0 };
  const details = new Set();
  const pending = new Set();
  let sampleLaunchSeen = false;
  function fail(kind, label) { counts[kind]++; if (label) details.add(label); }
  function containsNote(value = "") { return value.includes(note); }
  function navigation(url) {
    if (!url.startsWith(origin)) return;
    const { pathname, search, hash } = new URL(url);
    const isSampleLaunch = pathname === "/assess" && search === "?sample=front-squat";
    sampleLaunchSeen ||= isSampleLaunch;
    const allowed = !hash && (!search || isSampleLaunch || (pathname === "/assess" && search === "?sample=front-squat-synthetic"));
    if (!allowed || containsNote(url)) fail("leaks", "Unexpected app navigation URL");
  }
  function remote(url) {
    const parsed = new URL(url);
    return ["http:", "https:", "ws:", "wss:"].includes(parsed.protocol) && parsed.origin !== origin;
  }
  devtools.watch(session, (method, data) => {
    if (method === "Fetch.requestPaused") {
      const { requestId, request } = data;
      const blocked = remote(request.url);
      if (blocked) fail("thirdParty", "Blocked non-local request");
      const carriesNote = containsNote(request.url) || containsNote(request.postData) || containsNote(JSON.stringify(request.headers));
      const writes = request.method !== "GET" && request.method !== "HEAD";
      if (carriesNote) fail("leaks", "Symptom sentinel reached a request");
      if (writes) fail("leaks", "Unexpected outgoing write request");
      const refuse = blocked || carriesNote || writes;
      const task = devtools.send(refuse ? "Fetch.failRequest" : "Fetch.continueRequest",
        refuse ? { requestId, errorReason: "BlockedByClient" } : { requestId }, session);
      pending.add(task);
      task.catch(() => fail("requestFailures", "Could not resolve an intercepted request")).finally(() => pending.delete(task));
    }
    if (method === "Network.requestWillBeSent" && data.request.url.startsWith(`${origin}/`)) counts.requests++;
    if (method === "Network.webSocketCreated" && remote(data.url)) fail("thirdParty", "Non-local WebSocket");
    if (method === "Network.responseReceived" && data.response.status >= 400) {
      fail("httpErrors", `HTTP ${data.response.status} ${new URL(data.response.url).pathname}`);
    }
    if (method === "Network.loadingFailed" && !data.canceled) fail("requestFailures", data.errorText);
    if (method === "DOMStorage.domStorageItemAdded" || method === "DOMStorage.domStorageItemUpdated") {
      fail("leaks", "Unexpected browser storage write");
    }
    if (method === "Page.navigatedWithinDocument") navigation(data.url);
    if (method === "Page.frameNavigated" && !data.frame.parentId) navigation(data.frame.url);
    if (method === "Runtime.exceptionThrown") fail("pageErrors", "Uncaught page exception");
    if (method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(data.type)) {
      const message = data.args.map(arg => arg.value ?? arg.description ?? "").join(" ");
      if (data.type === "error") fail("consoleErrors", "Console error");
      if (/hydrat|react error #(418|423|425)/iu.test(message)) fail("hydrationWarnings", "React hydration warning");
    }
    if (method === "Log.entryAdded") {
      if (data.entry.source === "security" && /content security policy|violat/iu.test(data.entry.text)) fail("cspViolations", "CSP violation");
      if (data.entry.level === "error") fail("consoleErrors", `Browser log error (${data.entry.source})`);
    }
  });
  return { counts, sawSampleLaunch: () => sampleLaunchSeen, async check() {
    await Promise.allSettled(pending);
    assert.ok(Object.entries(counts).every(([key, count]) => key === "requests" || count === 0), [...details].join(", "));
  } };
}

async function assertLayout(page, width, path) {
  const layout = await page.evaluate(() => ({ viewport: window.innerWidth, client: document.documentElement.clientWidth,
    scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) }));
  assert.equal(layout.viewport, width, `${path} viewport width`);
  assert.ok(layout.scroll <= layout.client, `${path} overflowed by ${layout.scroll - layout.client} px`);
}

async function assertPrivateState(page) {
  const state = await page.evaluate(async () => ({ local: Object.keys(localStorage), session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).length, caches: (await caches.keys()).length, cookie: document.cookie }));
  assert.deepEqual(state, { local: [], session: [], databases: 0, caches: 0, cookie: "" }, "Unexpected persisted app data");
}

async function openPrint(page, label, capture) {
  await page.evaluate((text, intercept) => {
    const button = Array.from(document.querySelectorAll("button")).find(item => item.getClientRects().length && item.textContent.trim() === text);
    if (!button) throw new Error("Print button unavailable.");
    if (intercept) {
      const original = window.print;
      window.print = () => { window.print = original; };
    }
    setTimeout(() => button.click(), 0);
  }, label, capture);
}

async function checkPrintLayout(page, label, title, { includeNote = false, needle } = {}) {
  await openPrint(page, label, true);
  await waitFor("mounted print document", () => page.evaluate(() => !!document.querySelector(".print-document")));
  await page.send("Emulation.setEmulatedMedia", { media: "print" });
  try {
    const sheet = await page.evaluate((noteText, reportText) => {
      const print = document.querySelector(".print-document");
      return { title: print?.querySelector("h1")?.textContent, note: print?.textContent.includes(noteText),
        detail: !reportText || print?.textContent.includes(reportText), shown: Boolean(print?.getClientRects().length),
        workspaceHidden: !document.querySelector("main")?.getClientRects().length };
    }, note, needle ?? null);
    assert.deepEqual(sheet, { title, note: includeNote, detail: true, shown: true, workspaceHidden: true });
    const { data } = await page.send("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    assert.ok(Buffer.from(data, "base64").subarray(0, 5).equals(Buffer.from("%PDF-")), "Chromium did not render a PDF");
  } finally {
    await page.send("Emulation.setEmulatedMedia", { media: "" });
  }
  await waitFor("print document cleanup", () => page.evaluate(() => !document.querySelector(".print-document")));
}

/** Open the native print preview and verify focus returns to the triggering control after dismissal. */
async function checkNativePreview(devtools, page, label) {
  await openPrint(page, label, false);
  const findPreview = async () => (await devtools.send("Target.getTargets", { filter: [{}] })).targetInfos
    .find(target => target.url.startsWith(printPreviewUrl));
  const target = await waitFor("native Chromium print preview", findPreview);
  const { sessionId } = await devtools.send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
  const preview = pageFor(devtools, sessionId);
  await waitFor("native print cancel button", () => preview.evaluate(() => {
    const app = document.querySelector("print-preview-app")?.shadowRoot;
    const sidebar = app?.querySelector("print-preview-sidebar")?.shadowRoot;
    const buttons = sidebar?.querySelector("print-preview-button-strip")?.shadowRoot;
    const cancel = buttons?.querySelector(".cancel-button, #cancelButton");
    if (!cancel || cancel.disabled) return false;
    setTimeout(() => cancel.click(), 0);
    return true;
  }));
  await waitFor("native preview dismissal", async () => !(await findPreview()));
  await waitFor("native afterprint cleanup and restored focus", () => page.evaluate(text =>
    !document.querySelector(".print-document") && document.activeElement.textContent.trim() === text, label));
}

/**
 * Exercise the real example, synthetic switch, evidence jumps, chart alignment and return to local
 * upload.
 */
async function sampleFlow(devtools, page, origin, width, check, sawSampleLaunch) {
  await page.send("Page.navigate", { url: `${origin}/` });
  const sampleLink = 'main a[href="/assess?sample=front-squat"]';
  await page.see("Home sample link", sampleLink, "Try an example");
  await waitFor("Home load", () => page.evaluate(() => document.readyState === "complete"));
  await assertLayout(page, width, "Home");
  await page.click(sampleLink, "Try an example");
  const videoReplay = 'section[aria-label="Video replay"]';
  await page.see("real video evidence", videoReplay, "16.600 s");
  assert.ok(await page.evaluate(() => {
    const video = document.querySelector("video");
    return video.paused && !video.autoplay && video.currentTime === 16.6 &&
      document.querySelector('input[type="range"]').value === "16.6" &&
      document.querySelector('tr[aria-current="true"] th')?.getAttribute("aria-label") === "Rep 3, complete";
  }));
  await page.click("button", "Replay from start");
  await page.see("real video restart", videoReplay, "0.000 s");
  await page.click("button", "View rep 3 at 16.6\u00a0s");
  await page.see("real video jump", videoReplay, "16.600 s");
  await page.click("a", "Switch to the synthetic example");
  await page.see("synthetic replay", "#sample-replay-title", "Squat replay");
  assert.ok(sawSampleLaunch(), "Sample launch URL was not observed");
  assert.equal(await page.evaluate(() => location.pathname + location.search), "/assess");
  await page.see("interactive heading", "main h1", "Interactive example");
  await waitFor("current sample", () => page.evaluate(() =>
    document.querySelector('nav [aria-current="page"]')?.textContent.trim() === "Try an example"));
  assert.equal(await page.evaluate(() => !!document.querySelector('input[type="file"]')), false);
  await check("sample launch");

  const timeline = 'section[aria-labelledby="sample-replay-title"] input[type="range"]';
  await page.see("initial evidence frame", 'section[aria-labelledby="sample-replay-title"]', "Frame 61");
  await page.click("button", "Replay from start");
  await waitFor("restart paused", () => page.evaluate(selector => document.querySelector(selector)?.value === "0", timeline));
  await page.click("button", "Play");
  await waitFor("sample clock advance", () => page.evaluate(selector => Number(document.querySelector(selector)?.value) > 0, timeline));
  await page.click("button", "Pause");
  await page.focus(timeline);
  await page.key("Home");
  await page.key("ArrowRight");
  await waitFor("keyboard scrub", () => page.evaluate(selector => document.querySelector(selector)?.value === "1", timeline));
  await page.click("summary", "Technical measurements and charts");
  await page.click('[aria-label="Chart measurement unit"] button', "Changes from standing (pp)");
  await page.see("chart after unit switch", '[aria-label="Chart legend"]', "Right knee change from standing");
  await page.see("standing comparison", '[aria-label="Movement observations"]', "farther inward than it was while standing");
  await page.see("recurrence badge", '[aria-label="Repetition evidence"]', "3 of 3");
  await page.see("chart values", '[aria-label="Chart sample values"]', "ms");
  await waitFor("visible chart", () => page.evaluate(() => {
    const svg = document.querySelector(".recharts-surface");
    return svg && svg.getBoundingClientRect().width > 0 && svg.getBoundingClientRect().width <= svg.parentElement.clientWidth;
  }));
  await check("replay, chart, and recurrence");

  await page.click("summary", "Explore possible recording factors");
  await page.click("button", "Compare with a similar setup");
  await page.see("guided branch", "main", "Optional matched re-check");
  await page.click("button", "Play");
  const jumpLabel = await waitFor("2,000 ms evidence button", () => page.evaluate(() => Array.from(document.querySelectorAll("button"))
    .map(button => button.textContent.trim()).find(label => label.startsWith("Replay Rep 1") && /2\.000\s+s$/u.test(label))));
  await page.click("button", jumpLabel);
  await waitFor("aligned evidence seek", () => page.evaluate(selector => {
    const cursor = document.querySelector(".kinema-playback-cursor line, line.kinema-playback-cursor");
    const plot = document.querySelector("rect.cursor-crosshair");
    const expectedX = Number(plot?.getAttribute("x")) + Number(plot?.getAttribute("width")) * 2000 /
      Number(document.querySelector(selector)?.max);
    const replay = document.querySelector('#sample-replay-title')?.closest("section");
    return document.querySelector(selector)?.value === "2000" && replay?.textContent.includes("Play") &&
      document.querySelector('tr[aria-current="true"] th')?.getAttribute("aria-label") === "Rep 1, complete" &&
      cursor && plot && Math.abs(Number(cursor.getAttribute("x1")) - expectedX) < 0.1;
  }, timeline));
  await assertLayout(page, width, "Assess");
  await check("guided branch and evidence alignment");

  await page.click("summary", "Explore possible recording factors");
  await page.click("summary", "Technical measurements and charts");
  assert.equal(await page.evaluate(selector => document.querySelector(selector).value, timeline), "2000");
  await checkPrintLayout(page, "Print summary", "Axivley movement report", { needle: "Synthetic sample demo" });
  await checkNativePreview(devtools, page, "Print summary");
  await check("movement print rendering and native preview");
  await page.click("button", "Analyze your own video");
  await page.see("upload controls", 'input[type="file"]');
  await waitFor("current upload", () => page.evaluate(() =>
    document.querySelector('nav [aria-current="page"]')?.textContent.trim() === "Analyze a movement"));
  await assertPrivateState(page);
}

async function symptomFlow(devtools, page, width, check) {
  const intake = 'section[aria-labelledby="symptom-intake-heading"]';
  const button = `${intake} button`;
  const prompt = `${intake} h3`;
  const ask = async text => waitFor(text, () => page.evaluate((selector, title) =>
    document.activeElement?.matches(selector) && document.activeElement.textContent === title, prompt, text));
  if (width < 768) await page.click("nav button", "Menu");
  await page.click('nav a[href="/symptoms"]', "Explore symptoms");
  await page.see("symptom intake", "#symptom-intake-heading", "Describe your symptoms");
  await page.press(button, "Get started");
  await ask("Where do you feel it?");
  await page.focus(`${intake} select`);
  await page.key("ArrowDown");
  await page.key("Tab");
  await page.press(button, "Next");
  for (const title of ["Which side?", "How strong is the sensation?", "What does it feel like?", "How did it start?"]) {
    await ask(title);
    await page.press(button, "Skip");
  }
  const firstCheck = "Has your knee locked, given way, or swollen a lot, or have you been unable to put weight on it?";
  await ask(firstCheck);
  await page.press(`${intake} input[type="radio"]`, "Yes", " ");
  await page.see("affirmative screening guidance", `${intake} [role="status"] p`);
  await page.press(button, "Next");
  for (const title of ["Is your knee hot or red while you feel feverish or unwell?", "How long ago did it start?",
    "How often do you notice it?", "When do you notice it more?", "What seems to ease it?"]) {
    await ask(title);
    await page.press(button, "Skip");
  }
  await ask("Anything else you want to remember?");
  await page.focus(`${intake} textarea`);
  await page.send("Input.insertText", { text: note });
  await page.press(button, "Next");
  await ask("Review your answers");
  await page.see("flagged screening answer", `${intake} li`, `${firstCheck} Yes.`);
  await page.see("screen-only note", intake, note);
  await assertLayout(page, width, "Symptoms");
  await assertPrivateState(page);
  await check("keyboard intake, screening, and private draft");

  const handout = { needle: firstCheck };
  await checkPrintLayout(page, "Print symptom summary", "Axivley symptom summary", handout);
  await page.press(`${intake} input[type="checkbox"]`, undefined, " ");
  await checkPrintLayout(page, "Print symptom summary", "Axivley symptom summary", { ...handout, includeNote: true });
  assert.equal(await page.evaluate(selector => document.querySelector(`${selector} input[type="checkbox"]`)?.checked, intake), false);
  await checkNativePreview(devtools, page, "Print symptom summary");
  await check("symptom print rendering, one-print consent, and native preview");

  await page.press(button, "Clear intake");
  await waitFor("cleared intake focus", () => page.evaluate((selector, text) =>
    document.activeElement?.textContent === "Get started" && !document.querySelector(selector)?.textContent.includes(text), intake, note));
  assert.equal(await page.evaluate(() => location.pathname + location.search + location.hash), "/symptoms");
  await assertPrivateState(page);
  await check("intake clear and privacy");
}

async function historyFlow(page, width, check) {
  if (width < 768) await page.click("nav button", "Menu");
  await page.click('nav a[href="/history"]', "History");
  await page.see("empty History", "main", "No saved sessions.");
  await page.send("Page.reload");
  await waitFor("hydrated History after reload", () => page.evaluate(() => location.pathname === "/history" &&
    performance.getEntriesByType("navigation")[0]?.type === "reload" && document.querySelector("main")?.innerText.includes("No saved sessions.")));
  await assertLayout(page, width, "History");
  await assertPrivateState(page);
  await check("History reload");
}

async function runViewport(devtools, origin, viewport) {
  const { browserContextId } = await devtools.send("Target.createBrowserContext");
  const { targetId } = await devtools.send("Target.createTarget", { url: "about:blank", browserContextId, newWindow: true });
  const { sessionId } = await devtools.send("Target.attachToTarget", { targetId, flatten: true });
  const page = pageFor(devtools, sessionId);
  const verification = monitor(devtools, sessionId, origin);
  const completed = [];
  const check = async label => { await verification.check(); completed.push(label); };
  try {
    await Promise.all(["Page.enable", "Runtime.enable", "Network.enable", "Log.enable", "Fetch.enable", "DOMStorage.enable"]
      .map(method => page.send(method)));
    await page.send("Page.bringToFront");
    await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.send("Emulation.setDeviceMetricsOverride", { ...viewport, deviceScaleFactor: 1 });
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await page.send("Page.navigate", { url: `${origin}/methodology` });
    await page.see("methodology heading", "h1", "How Axivley works");
    await waitFor("methodology load", () => page.evaluate(() => document.readyState === "complete"));
    await assertLayout(page, viewport.width, "Methodology");
    await page.press("main summary");
    await page.see("tracking thresholds", "details[open] p", "visibility");
    assert.ok(await page.evaluate(() =>
      [...document.querySelectorAll("main a, main summary, footer a")].every(item => item.offsetHeight >= 44)));
    await assertPrivateState(page);
    await check("methodology layout, keyboard access and privacy");
    await sampleFlow(devtools, page, origin, viewport.width, check, verification.sawSampleLaunch);
    await symptomFlow(devtools, page, viewport.width, check);
    await historyFlow(page, viewport.width, check);
    return { viewport: `${viewport.width} × ${viewport.height}`, passed: completed.length, failed: 0, ...verification.counts };
  } catch (error) {
    return { viewport: `${viewport.width} × ${viewport.height}`, passed: completed.length, failed: 1,
      error: error.message, ...verification.counts };
  } finally {
    devtools.unwatch(sessionId);
    await devtools.send("Target.disposeBrowserContext", { browserContextId });
  }
}

try {
  const { values } = parseArgs({ options: { "base-url": { type: "string", default: "http://127.0.0.1:3000" }, browser: { type: "string" } } });
  const origin = await productionOrigin(values["base-url"]);
  const browser = await findBrowser(values.browser);
  await withBrowser(browser, async devtools => {
    const { product } = await devtools.send("Browser.getVersion");
    console.log(product);
    for (const viewport of viewports) {
      const result = await runViewport(devtools, origin, viewport);
      console.log(JSON.stringify(result));
      if (result.failed) process.exitCode = 1;
    }
  });
} catch (error) {
  console.error(`Browser smoke failed: ${error.message}`);
  process.exitCode = 1;
}
