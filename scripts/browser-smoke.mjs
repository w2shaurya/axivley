import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";

const viewports = [{ width: 375, height: 812, mobile: true }, { width: 1440, height: 960, mobile: false }];
const note = "KinemaSmokeNote-4A91";
const printPreviewUrl = "chrome://print/";
const keys = { Enter: 13, Tab: 9, ArrowDown: 40, ArrowRight: 39, Home: 36, " ": 32 };
const windowsBrowsers = [
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
  process.env["PROGRAMFILES(X86)"] && join(process.env["PROGRAMFILES(X86)"], "Microsoft/Edge/Application/msedge.exe"),
];
const browserCandidates = {
  win32: windowsBrowsers,
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
};

async function findBrowser(override) {
  if (override) return override;
  for (const candidate of browserCandidates[process.platform] ?? []) {
    if (candidate && await access(candidate).then(() => true, () => false)) return candidate;
  }
  throw new Error("Pass --browser with an installed Chromium executable.");
}

async function waitFor(description, check, timeoutMs = 12_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await delay(80);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

class DevTools {
  #socket;
  #nextId = 0;
  #pending = new Map();
  #listeners = new Map();

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.id !== undefined) {
        const complete = this.#pending.get(message.id);
        if (complete) complete(message);
      } else {
        this.#listeners.get(message.sessionId)?.(message.method, message.params);
      }
    });
    socket.addEventListener("close", () => {
      for (const complete of this.#pending.values()) complete({ error: { message: "Chromium disconnected" } });
    });
  }

  send(method, params = {}, sessionId) {
    const id = ++this.#nextId;
    return new Promise((resolve, reject) => {
      if (this.#socket.readyState !== WebSocket.OPEN) return reject(new Error("Chromium disconnected."));
      const timeout = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} timed out.`));
      }, 12_000);
      this.#pending.set(id, message => {
        clearTimeout(timeout);
        this.#pending.delete(id);
        if (message.error) reject(new Error(`${method}: ${message.error.message}`));
        else resolve(message.result);
      });
      this.#socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  watch(session, listener) { this.#listeners.set(session, listener); }
  unwatch(session) { this.#listeners.delete(session); }
  close() { this.#socket.close(); }
}

async function connectBrowser(profile, browserProcess) {
  const port = await waitFor("Chromium DevTools", async () => {
    if (browserProcess.exitCode !== null) throw new Error(`Chromium exited with code ${browserProcess.exitCode}.`);
    return readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
  });
  const [number, endpoint] = port.trim().split(/\r?\n/u);
  const socket = new WebSocket(`ws://127.0.0.1:${number}${endpoint}`);
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.close();
      reject(new Error("Chromium DevTools connection timed out."));
    }, 5_000);
    socket.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Chromium DevTools connection failed.")); }, { once: true });
  });
  return new DevTools(socket);
}

async function withBrowser(executable, run) {
  const tempRoot = await realpath(tmpdir());
  const profile = await mkdtemp(join(tempRoot, "kinema-browser-smoke-"));
  const browserProcess = spawn(executable, [
    `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-extensions", "--disable-sync", "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
    "--disable-features=CalculateNativeWinOcclusion", "--lang=en-US", "about:blank",
  ], { stdio: "ignore", windowsHide: true });
  const started = once(browserProcess, "spawn");
  let devtools;
  try {
    await started;
    devtools = await connectBrowser(profile, browserProcess);
    await run(devtools);
  } finally {
    if (devtools) await devtools.send("Browser.close").catch(() => {});
    devtools?.close();
    if (browserProcess.pid && browserProcess.exitCode === null && browserProcess.signalCode === null) {
      const exited = once(browserProcess, "exit");
      if (!devtools) browserProcess.kill();
      await Promise.race([exited, delay(2_000)]);
      if (browserProcess.exitCode === null && browserProcess.signalCode === null) browserProcess.kill();
      await Promise.race([exited, delay(2_000)]);
    }
    const actual = await realpath(profile).catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (actual) {
      assert.ok(relative(tempRoot, dirname(actual)) === "" && relative(profile, actual) === "", "Temporary profile resolved elsewhere.");
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}

function pageFor(devtools, session) {
  const send = (method, params) => devtools.send(method, params, session);
  async function evaluate(fn, ...args) {
    const expression = `(${fn.toString()})(${args.map(arg => JSON.stringify(arg)).join(",")})`;
    let result;
    try {
      result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    } catch (error) {
      if (/context.*(?:destroyed|not be found)|navigat/iu.test(error.message)) return undefined;
      throw error;
    }
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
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
    const allowed = !hash && (!search || isSampleLaunch);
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
    if (method === "Network.responseReceived" && data.response.status >= 400) fail("httpErrors", `HTTP ${data.response.status}`);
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

async function sampleFlow(devtools, page, origin, width, check, sawSampleLaunch) {
  await page.send("Page.navigate", { url: `${origin}/` });
  const sampleLink = 'a[href="/assess?sample=front-squat"]';
  await page.see("Home sample link", sampleLink, "Try sample session");
  await waitFor("Home load", () => page.evaluate(() => document.readyState === "complete"));
  await assertLayout(page, width, "Home");
  await page.click(sampleLink, "Try sample session");
  await page.see("synthetic replay", "#sample-replay-title", "Squat replay");
  assert.ok(sawSampleLaunch(), "Sample launch URL was not observed");
  assert.equal(await page.evaluate(() => location.pathname + location.search), "/assess");
  await check("sample launch");

  const timeline = 'section[aria-labelledby="sample-replay-title"] input[type="range"]';
  await page.click("button", "Play");
  await waitFor("sample clock advance", () => page.evaluate(selector => Number(document.querySelector(selector)?.value) > 0, timeline));
  await page.click("button", "Pause");
  await page.focus(timeline);
  await page.key("Home");
  await page.key("ArrowRight");
  await waitFor("keyboard scrub", () => page.evaluate(selector => document.querySelector(selector)?.value === "1", timeline));
  await page.click('[aria-label="Chart measurement unit"] button', "Changes from neutral (pp)");
  await page.see("chart after unit switch", '[aria-label="Chart legend"]', "Right knee change from neutral");
  await page.see("recurrence badge", '[aria-label="Repetition evidence"]', "3 of 3");
  await check("replay, chart, and recurrence");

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

  await checkPrintLayout(page, "Print movement report", "Kinema movement report", { needle: "Synthetic sample demo" });
  await checkNativePreview(devtools, page, "Print movement report");
  await check("movement print rendering and native preview");
}

async function symptomFlow(devtools, page, width, check) {
  const intake = 'section[aria-labelledby="symptom-intake-heading"]';
  const button = `${intake} button`;
  const prompt = `${intake} h3`;
  const ask = async text => waitFor(text, () => page.evaluate((selector, title) =>
    document.activeElement?.matches(selector) && document.activeElement.textContent === title, prompt, text));
  await page.click('nav a[href="/symptoms"]', "Symptoms");
  await page.see("symptom intake", "#symptom-intake-heading", "Symptom intake");
  await page.press(button, "Start intake");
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
  await checkPrintLayout(page, "Print symptom summary", "Kinema symptom summary", handout);
  await page.press(`${intake} input[type="checkbox"]`, undefined, " ");
  await checkPrintLayout(page, "Print symptom summary", "Kinema symptom summary", { ...handout, includeNote: true });
  assert.equal(await page.evaluate(selector => document.querySelector(`${selector} input[type="checkbox"]`)?.checked, intake), false);
  await checkNativePreview(devtools, page, "Print symptom summary");
  await check("symptom print rendering, one-print consent, and native preview");

  await page.press(button, "Clear intake");
  await waitFor("cleared intake focus", () => page.evaluate((selector, text) =>
    document.activeElement?.textContent === "Start intake" && !document.querySelector(selector)?.textContent.includes(text), intake, note));
  assert.equal(await page.evaluate(() => location.pathname + location.search + location.hash), "/symptoms");
  await assertPrivateState(page);
  await check("intake clear and privacy");
}

async function historyFlow(page, width, check) {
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
  const base = new URL(values["base-url"]);
  assert.ok(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
    !base.username && !base.password && base.href === `${base.origin}/`, "Use a loopback HTTP origin for --base-url.");
  const probe = await fetch(base, { signal: AbortSignal.timeout(5_000) });
  const csp = probe.headers.get("content-security-policy");
  await probe.body?.cancel();
  assert.ok(probe.ok && csp && !csp.includes("'unsafe-eval'"), "Start the Kinema production server with npm run start before running the smoke check.");
  const browser = await findBrowser(values.browser);
  await withBrowser(browser, async devtools => {
    const { product } = await devtools.send("Browser.getVersion");
    console.log(product);
    for (const viewport of viewports) {
      const result = await runViewport(devtools, base.origin, viewport);
      console.log(JSON.stringify(result));
      if (result.failed) process.exitCode = 1;
    }
  });
} catch (error) {
  console.error(`Browser smoke failed: ${error.message}`);
  process.exitCode = 1;
}
