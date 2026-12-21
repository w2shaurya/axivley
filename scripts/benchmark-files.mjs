import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export class CliError extends Error {}

export function requireValue(condition, message) {
  if (!condition) throw new CliError(message);
}

export function isMain(url) {
  return process.argv[1] && resolve(process.argv[1]) === fileURLToPath(url);
}

export async function runCli(main, label) {
  try {
    await main();
  } catch (error) {
    console.error(`${label}: ${error instanceof CliError ? error.message : "Check the command and local inputs."}`);
    process.exitCode = 1;
  }
}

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

export async function fileInfo(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function readJson(path) {
  const bytes = await readFile(path);
  return { bytes, value: JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/u, "")) };
}

export async function readManifest(path, load) {
  try {
    const [{ bytes, value }, { parseAnnotationManifest }, { catalogSplit }] = await Promise.all([
      readJson(path), load("manifest"), load("catalog"),
    ]);
    const cases = Array.isArray(value?.cases) ? value.cases.map(entry =>
      entry?.split === "held_out" ? { ...entry, split: "held-out" } : entry) : value?.cases;
    const manifest = parseAnnotationManifest({ ...value, cases });
    const clipSplits = new Map();
    for (const { clipId, split } of manifest.cases) {
      const catalog = catalogSplit(clipId);
      requireValue(!split || !catalog || split === catalog, `Split conflicts with the catalog for ${clipId}.`);
      if (split || catalog) clipSplits.set(clipId, split ?? catalog);
    }
    return { manifest: { ...manifest, cases: manifest.cases.map(entry => ({ ...entry, split: clipSplits.get(entry.clipId) })) },
      digest: digest(bytes) };
  } catch (error) {
    if (error instanceof CliError) throw error;
    throw new CliError("Could not read a valid annotations.v1 manifest.");
  }
}

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
export async function fileDigest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export function splitDir(split) {
  return split === "development" ? "dev" : split;
}

export const videoExtension = name => /\.(mov|mp4)$/iu.exec(name)?.[1].toLowerCase();

export function subpath(root, path) {
  const result = relative(root, path);
  requireValue(result && !isAbsolute(result) && result.split(sep)[0] !== "..", "A path escapes its benchmark directory.");
  return result.split(sep).join("/");
}

// Check existing components before creating or reading a descendant.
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

export async function atomicWrite(path, contents) {
  const temporary = join(dirname(path), `.kinema-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, contents, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export const jsonText = value => `${JSON.stringify(value, null, 2)}\n`;
