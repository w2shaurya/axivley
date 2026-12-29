/** Seals Axivley's held-out inputs and verifies their identity before extraction or scoring. */

import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { primaryPaths, readBrowserLog } from "./attempt-log.mjs";
import { productionOrigin } from "./browser-cdp.mjs";
import { CliError, deploymentCommit, digest, fileDigest, fileInfo, fileSha, gitState, isMain, readJson, readManifest, requireValue, rootedPath, runCli, subpath,
  videoExtension, withBenchmarkModules } from "./benchmark-files.mjs";

const draftHeader = "# Kinema held-out seal v1";
const finalHeader = "# Kinema held-out seal v2";

async function videoInventory(root, directory, clipIds) {
  const names = await readdir(await rootedPath(root, directory), { withFileTypes: true }).catch(error => {
    if (directory === "mp4" && error.code === "ENOENT") return [];
    throw error;
  });
  const inventory = new Map();
  for (const entry of names) {
    const ext = videoExtension(entry.name);
    if (!ext) continue;
    const id = entry.name.slice(0, -4);
    requireValue(entry.isFile() && clipIds.has(id) && !inventory.has(id) &&
      (directory === "raw" || ext === "mp4"), `Invalid or duplicate video in the held-out ${directory} directory.`);
    inventory.set(id, `${directory}/${entry.name}`);
  }
  return inventory;
}

/** Collect the manifest and available video paths for the held-out catalog before hashing. */
async function inventory(root, manifestPath, load) {
  const relativeManifest = subpath(root, manifestPath);
  requireValue(!/[\r\n]/u.test(relativeManifest) && /\.json$/iu.test(relativeManifest), "Use a JSON manifest under the held-out directory.");
  const manifestFile = await rootedPath(root, relativeManifest);
  requireValue((await fileInfo(manifestFile))?.isFile(), "The held-out manifest must be a regular file.");
  const [{ manifest, digest }, { catalogCases }] = await Promise.all([readManifest(manifestFile, load), load("catalog")]);
  const ids = new Set(manifest.cases.map(entry => entry.clipId));
  const catalog = catalogCases("held-out", ids.size === 24);
  const primary = primaryPaths(manifest.cases);
  requireValue(manifest.cases.every(entry => entry.split === "held-out") && ids.size === catalog.length &&
    catalog.every(entry => primary.get(entry.clipId) === entry.requestedProtocol),
  "The seal requires the complete held-out catalog or the 24-clip squat fallback.");
  const [raw, mp4] = await Promise.all([videoInventory(root, "raw", ids), videoInventory(root, "mp4", ids)]);
  requireValue(raw.size === ids.size, "A held-out clip is missing its raw video.");
  return { relativeManifest, manifestDigest: digest, cases: manifest.cases, paths: [relativeManifest, ...raw.values(), ...mp4.values()].sort() };
}

/**
 * Read the draft or final header and reject duplicate paths, invalid digests and mismatched
 * deployment commits.
 */
function parseSeal(text) {
  const [header, gitLine, manifestLine, ...lines] = text.trimEnd().split(/\r?\n/u);
  const final = header === finalHeader;
  const head = gitLine?.match(/^# git ([a-f0-9]{40})$/u)?.[1];
  const manifest = manifestLine?.match(/^# manifest (.+)$/u)?.[1];
  requireValue((final || header === draftHeader) && head && manifest, "Invalid held-out seal header.");
  const deployment = final ? lines.shift()?.match(/^# deployment (\S+)$/u)?.[1] : null;
  requireValue(!final || deploymentCommit(deployment) === head, "Invalid held-out deployment ID.");
  const digitize = final && lines[0]?.startsWith("# digitize ") ? lines.shift().slice(11) : null;
  const entries = new Map();
  for (const line of lines) {
    const [hash, separator, path] = [line.slice(0, 64), line.slice(64, 66), line.slice(66)];
    requireValue(fileSha.test(hash) && separator === "  " && path && !entries.has(path), "Invalid or duplicate held-out seal entry.");
    entries.set(path, hash);
  }
  return { final, head, manifest, deployment, digitize, entries };
}

async function digitizationInput(root, path, manifest, load) {
  const name = subpath(root, path);
  requireValue(/\.json$/iu.test(name) && !/[\r\n]/u.test(name) && name.toLowerCase() !== manifest.toLowerCase(),
    "Use a separate digitization JSON under the held-out directory.");
  const file = await rootedPath(root, name);
  requireValue((await fileInfo(file))?.isFile(), "The sealed digitization must be a regular file.");
  try {
    const [{ bytes, value }, { parseDigitization }] = await Promise.all([readJson(file), load("digitize-reference")]);
    return { name, value: parseDigitization(value), digest: digest(bytes) };
  } catch {
    throw new CliError("Could not read a valid kinema.digitize.v1 file.");
  }
}

/**
 * Verify the sealed inventory and checkout identity, checking deployment and digitization details
 * when required.
 */
export async function verifyLock(file, directory, load, options = {}) {
  const { manifestPath, manifestDigest, requireClean, requireFinal, digitizePath } = options;
  const root = resolve(directory);
  requireValue((await fileInfo(file))?.isFile(), "The held-out seal must be a regular file.");
  const bytes = await readFile(file);
  const seal = parseSeal(bytes.toString("utf8"));
  requireValue(!requireFinal || seal.final, "Official held-out scoring requires a final seal.");
  requireValue(!digitizePath || seal.digitize && subpath(root, resolve(digitizePath)) === seal.digitize,
    "The selected digitization file is absent from the final seal.");
  const sealedManifest = await rootedPath(root, seal.manifest);
  requireValue(!manifestPath || subpath(root, resolve(manifestPath)) === seal.manifest, "The seal belongs to a different manifest.");
  const head = await gitState(requireClean || seal.final);
  requireValue(seal.head === head, "The held-out seal records a different Git commit.");
  const current = await inventory(root, sealedManifest, load);
  const digitization = seal.digitize === null ? null
    : await digitizationInput(root, await rootedPath(root, seal.digitize), seal.manifest, load);
  const paths = [...current.paths, ...(digitization ? [digitization.name] : [])].sort();
  requireValue(!manifestDigest || manifestDigest === current.manifestDigest, "The held-out manifest changed during preflight.");
  const sealedPaths = [...seal.entries.keys()];
  requireValue(paths.length === sealedPaths.length &&
    paths.every((path, index) => path === sealedPaths[index]), "The held-out inventory differs from the seal.");
  for (const [index, path] of paths.entries()) {
    const hash = path === current.relativeManifest ? current.manifestDigest : path === digitization?.name
      ? digitization.digest : await fileDigest(await rootedPath(root, path));
    requireValue(hash === seal.entries.get(path), `Held-out checksum mismatch at entry ${index + 1}.`);
  }
  return { ...seal, digest: digest(bytes), digitization: digitization?.value ?? null,
    cases: current.cases, manifestDigest: current.manifestDigest };
}

/**
 * Require an explicit held-out flag and a verified seal for any held-out request. Other splits
 * need no seal.
 */
export async function requireHeldOutSeal(cases, values, manifestDigest, load, options = {}) {
  const containsHeldOut = cases.some(entry => entry.split === "held-out");
  if (!containsHeldOut) return null;
  requireValue(values["allow-held-out"] && values["verify-lock"] && values["video-root"],
    "Held-out cases require --allow-held-out, --verify-lock, and --video-root.");
  return verifyLock(resolve(values["verify-lock"]), resolve(values["video-root"], "held-out"), load,
    { ...options, manifestPath: values.manifest, manifestDigest });
}

async function servedDeployment(base, commit) {
  try {
    const origin = await productionOrigin(base);
    const response = await fetch(`${origin}/assess`, { redirect: "error", signal: AbortSignal.timeout(5000) });
    const html = await response.text();
    const deployment = /<html\b[^>]*\bdata-dpl-id="([^"]+)"/iu.exec(html)?.[1];
    if (response.ok && deploymentCommit(deployment) === commit) return deployment;
  } catch {
    // Report the required build without printing the origin or response.
  }
  throw new CliError("Start a production build made with --kinema-final from this clean commit.");
}

async function main() {
  const { values } = parseArgs({ options: {
    create: { type: "boolean" }, verify: { type: "boolean" }, dir: { type: "string" }, manifest: { type: "string" },
    out: { type: "string" }, file: { type: "string" }, "require-clean": { type: "boolean" },
    final: { type: "boolean" }, "base-url": { type: "string" }, digitize: { type: "string" }, "browser-log": { type: "string" },
  } });
  const { create, verify, dir, manifest, out, file, "require-clean": requireClean, "browser-log": log } = values;
  requireValue(dir && (create && !verify && manifest && out && !file || verify && !create && file && !manifest && !out),
    "Use --create --dir <dir> --manifest <path> --out <path> or --verify --file <path> --dir <dir>.");
  requireValue(values.final ? create && values["base-url"] : !values["base-url"] && !values.digitize,
    "Use --create --final --base-url <loopback-origin> with optional --digitize <file>.");
  requireValue(!log || verify, "Use --browser-log with --verify after browser extraction.");
  await withBenchmarkModules(async load => {
    if (verify) {
      const seal = await verifyLock(resolve(file), dir, load, { requireClean, requireFinal: Boolean(log) });
      const browserLog = log ? await readBrowserLog(log, seal.manifestDigest, seal.cases, seal) : null;
      console.log(`Verified ${seal.entries.size} held-out checksums and the Git commit.`);
      if (browserLog) console.log(`Attempt-log SHA-256 ${browserLog.attemptLogSha256}.`);
      return;
    }
    const output = resolve(out);
    if (await fileInfo(output)) throw new CliError("Seal output already exists. Choose a new path.");
    const root = resolve(dir);
    const head = await gitState(requireClean || values.final);
    const deployment = values.final ? await servedDeployment(values["base-url"], head) : null;
    const { relativeManifest, manifestDigest, paths } = await inventory(root, resolve(manifest), load);
    const digitization = values.digitize ? await digitizationInput(root, resolve(values.digitize), relativeManifest, load) : null;
    const lines = [values.final ? finalHeader : draftHeader, `# git ${head}`, `# manifest ${relativeManifest}`];
    if (deployment) lines.push(`# deployment ${deployment}`);
    if (digitization) {
      lines.push(`# digitize ${digitization.name}`);
      paths.push(digitization.name);
      paths.sort();
    }
    for (const path of paths) {
      const hash = path === relativeManifest ? manifestDigest : path === digitization?.name
        ? digitization.digest : await fileDigest(await rootedPath(root, path));
      lines.push(`${hash}  ${path}`);
    }
    if (values.final) requireValue(await gitState(true) === head, "The analysis commit changed during sealing.");
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, `${lines.join("\n")}\n`, { flag: "wx" });
    console.log(`Sealed ${paths.length} held-out inputs and the Git commit.`);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Held-out lock");
