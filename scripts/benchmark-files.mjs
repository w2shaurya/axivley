/** Shares file validation, hashing and command-line utilities across Axivley's benchmark scripts. */

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const git = promisify(execFile);
const checkout = fileURLToPath(new URL("../", import.meta.url));
export const gitSha = /^[a-f0-9]{40}$/u;
export const fileSha = /^[a-f0-9]{64}$/u;
/** Extract the commit from a recognized final deployment identifier. */
export const deploymentCommit = value => typeof value === "string" &&
  /^kinema-([a-f0-9]{40})-[a-f0-9]{32}$/u.exec(value)?.[1];

/** Read the checkout commit and optionally require a clean tree outside private benchmark storage. */
export async function gitState(requireClean) {
  const options = { cwd: checkout, windowsHide: true };
  const [{ stdout }, { stdout: status }] = await Promise.all([
    git("git", ["rev-parse", "HEAD"], options),
    git("git", ["status", "--porcelain", requireClean ? "--untracked-files=normal" : "--untracked-files=no", "--",
      ".", ":(exclude)benchmarks/private", ":(exclude)benchmarks/private/**"], options),
  ]);
  const head = stdout.trim();
  requireValue(gitSha.test(head), "Could not identify the analysis commit.");
  if (status.trim()) {
    requireValue(!requireClean, "Use a clean Git checkout for final held-out evaluation.");
    console.warn("Tracked files are dirty. The seal records HEAD.");
  }
  return head;
}

/** Marks an error message suitable for display by a benchmark command. */
export class CliError extends Error {}

/** Stop the command with a user-facing error when a required condition fails. */
export function requireValue(condition, message) {
  if (!condition) throw new CliError(message);
}

/** Detect direct execution so imports can reuse helpers without starting a command. */
export function isMain(url) {
  return process.argv[1] && resolve(process.argv[1]) === fileURLToPath(url);
}

/**
 * Report known input errors and set a failing exit status without exposing unexpected exception
 * details.
 */
export async function runCli(main, label) {
  try {
    await main();
  } catch (error) {
    console.error(`${label}: ${error instanceof CliError ? error.message : "Check the command and local inputs."}`);
    process.exitCode = 1;
  }
}

/** Load the checkout's TypeScript modules through Vite and close the server after the callback. */
export async function withBenchmarkModules(run) {
  const { createServer } = await import("vite");
  const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasWarned: false };
  const server = await createServer({
    configFile: false, resolve: { tsconfigPaths: true }, appType: "custom", customLogger: quiet,
    server: { middlewareMode: true, watch: null, ws: false },
  });
  try {
    await run(name => server.ssrLoadModule(name.startsWith("/") ? name : `/src/lib/benchmark/${name}.ts`));
  } finally {
    await server.close();
  }
}

/** Inspect a path without following a symbolic link. Return null for a missing entry. */
export async function fileInfo(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/** Retain the original bytes alongside parsed JSON for provenance checks. */
export async function readJson(path) {
  const bytes = await readFile(path);
  return { bytes, value: parseJsonBytes(bytes) };
}

/** Parse UTF-8 JSON with an optional leading byte order mark. */
export const parseJsonBytes = bytes => JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/u, ""));

/** Validate annotations with the shared schema and hash the source bytes. */
export async function readManifest(path, load) {
  try {
    const [{ bytes, value }, { parseAnnotationManifest }] = await Promise.all([
      readJson(path), load("manifest"),
    ]);
    return { manifest: parseAnnotationManifest(value), digest: digest(bytes) };
  } catch (error) {
    if (error instanceof CliError) throw error;
    const known = /^(?:Invalid annotation case \d+|Invalid annotation split|Annotation split conflicts with the catalog|Held-out catalog IDs require an explicit held-out split)\.$/u;
    throw new CliError(known.test(error.message) ? error.message : "Could not read a valid annotations.v1 manifest.");
  }
}

/** Produce a lowercase hexadecimal SHA-256 digest of the supplied bytes. */
export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
/** Hash a file incrementally to avoid loading a full recording into memory. */
export async function fileDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

/** Map the development split to its abbreviated directory name. */
export function splitDir(split) {
  return split === "development" ? "dev" : split;
}

/** Recognize MOV and MP4 filenames and normalize the extension to lowercase. */
export const videoExtension = name => /\.(mov|mp4)$/iu.exec(name)?.[1].toLowerCase();

/** Return a slash-separated relative path strictly below the benchmark root. */
export function subpath(root, path) {
  const result = relative(root, path);
  requireValue(result && !isAbsolute(result) && result.split(sep)[0] !== "..", "A path escapes its benchmark directory.");
  return result.split(sep).join("/");
}

// Check existing components before creating or reading a descendant.
/** Check containment and reject redirected path components before reading or creating a descendant. */
export async function rootedPath(root, path, { createParents = false } = {}) {
  const rootPath = resolve(root);
  const result = resolve(rootPath, path.replaceAll("\\", "/"));
  const parts = subpath(rootPath, result).split("/");
  requireValue(relative(rootPath, await realpath(rootPath)) === "", "A benchmark directory resolves elsewhere.");
  let current = rootPath;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    let info = await fileInfo(current);
    if (!info && createParents && index < parts.length - 1) {
      await mkdir(current, { recursive: true });
      info = await fileInfo(current);
    }
    requireValue(!info?.isSymbolicLink() && (index === parts.length - 1 || !info || info.isDirectory()),
      "A benchmark path has a redirected or invalid component.");
  }
  requireValue(relative(rootPath, await realpath(dirname(result)).catch(error => {
    if (error.code === "ENOENT") return dirname(result);
    throw error;
  })).split(sep)[0] !== "..", "A benchmark path resolves outside its directory.");
  return result;
}

/** Write to an exclusive temporary file beside the target, then rename it and clean up on failure. */
export async function atomicWrite(path, contents) {
  const temporary = join(dirname(path), `.kinema-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, contents, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Serialize indented JSON with a trailing newline for benchmark reports. */
export const jsonText = value => `${JSON.stringify(value, null, 2)}\n`;
