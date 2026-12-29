/** Provides Chromium DevTools sessions and page helpers for Axivley's browser checks. */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { access, mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const windowsBrowsers = [
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, "Google/Chrome/Application/chrome.exe"),
  process.env["PROGRAMFILES(X86)"] && join(process.env["PROGRAMFILES(X86)"], "Google/Chrome/Application/chrome.exe"),
  process.env["PROGRAMFILES(X86)"] && join(process.env["PROGRAMFILES(X86)"], "Microsoft/Edge/Application/msedge.exe"),
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, "Microsoft/Edge/Application/msedge.exe"),
];
const browserCandidates = {
  win32: windowsBrowsers,
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/microsoft-edge", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
};

/** Use the supplied executable or locate an installed Chromium browser for the current platform. */
export async function findBrowser(override) {
  if (override) return override;
  for (const candidate of browserCandidates[process.platform] ?? []) {
    if (candidate && await access(candidate).then(() => true, () => false)) return candidate;
  }
  throw new Error("Pass --browser with an installed Chromium executable.");
}

/** Poll for a truthy result until the timeout in milliseconds, then report the pending condition. */
export async function waitFor(description, check, timeoutMs = 12_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const result = await check();
    if (result) return result;
    await delay(80);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

/**
 * Route protocol responses by request ID and browser events by session. Reject pending calls when
 * the socket closes.
 */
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

/**
 * Launch Chromium with a temporary profile and close the browser and remove its profile after the
 * callback.
 */
export async function withBrowser(executable, run, { args = [] } = {}) {
  const tempRoot = await realpath(tmpdir());
  const profile = await mkdtemp(join(tempRoot, "kinema-browser-smoke-"));
  const browserProcess = spawn(executable, [
    `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-extensions", "--disable-sync", "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
    "--disable-features=CalculateNativeWinOcclusion", "--lang=en-US", ...args, "about:blank",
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

/**
 * Bind DevTools commands and page evaluation to a target session. Navigation can invalidate the
 * execution context.
 */
export function pageFor(devtools, session) {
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
  return { send, evaluate };
}

/**
 * Require a loopback HTTP origin and check the production content security policy before running
 * browser checks.
 */
export async function productionOrigin(url) {
  const base = new URL(url);
  assert.ok(base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
    !base.username && !base.password && base.href === `${base.origin}/`, "Use a loopback HTTP origin for --base-url.");
  const probe = await fetch(base, { signal: AbortSignal.timeout(5_000), redirect: "error" });
  const csp = probe.headers.get("content-security-policy");
  await probe.body?.cancel();
  assert.ok(probe.ok && csp && !csp.includes("'unsafe-eval'"), "Start the Axivley production server with npm run start before running the smoke check.");
  return base.origin;
}
