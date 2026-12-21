import { execFile } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs, promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { CliError, fileDigest, fileInfo, isMain, readManifest, requireValue, rootedPath, runCli, subpath,
  videoExtension, withBenchmarkModules } from "./benchmark-files.mjs";

const git = promisify(execFile);
const checkout = fileURLToPath(new URL("../", import.meta.url));
const gitSha = /^[a-f0-9]{40}$/u;
const fileSha = /^[a-f0-9]{64}$/u;
const sealHeader = "# Kinema held-out seal v1";

async function gitState(requireClean) {
  const options = { cwd: checkout, windowsHide: true };
  const [{ stdout: head }, { stdout: status }] = await Promise.all([
    git("git", ["rev-parse", "HEAD"], options),
    git("git", ["status", "--porcelain", "--untracked-files=no", "--", ":!:benchmarks/private/**"], options),
  ]);
  requireValue(gitSha.test(head.trim()), "Could not identify the analysis commit.");
  if (status.trim()) {
    requireValue(!requireClean, "Tracked files are dirty. Use a clean checkout to require a clean commit.");
    console.warn("Tracked files are dirty. The seal records HEAD.");
  }
  return head.trim();
}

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
      (directory === "raw" || entry.name === `${id}.mp4`), `Invalid or duplicate video in the held-out ${directory} directory.`);
    inventory.set(id, `${directory}/${entry.name}`);
  }
  return inventory;
}

async function inventory(root, manifestPath, load) {
  const relativeManifest = subpath(root, manifestPath);
  requireValue(!/[\r\n]/u.test(relativeManifest) && /\.json$/iu.test(relativeManifest), "Use a JSON manifest under the held-out directory.");
  const manifestFile = await rootedPath(root, relativeManifest);
  requireValue((await fileInfo(manifestFile))?.isFile(), "The held-out manifest must be a regular file.");
  const [{ manifest, digest }, { catalogCases }] = await Promise.all([readManifest(manifestFile, load), load("catalog")]);
  const ids = new Set(manifest.cases.map(entry => entry.clipId));
  const catalog = catalogCases("held-out", ids.size === 24);
  const primaryKeys = new Set(manifest.cases.filter(entry => entry.caseRole !== "cross-view")
    .map(entry => `${entry.clipId}/${entry.requestedProtocol}`));
  requireValue(manifest.cases.every(entry => entry.split === "held-out") && ids.size === catalog.length &&
    catalog.every(entry => primaryKeys.has(`${entry.clipId}/${entry.requestedProtocol}`)),
  "The seal requires the complete held-out catalog or the 24-clip squat fallback.");
  const [raw, mp4] = await Promise.all([videoInventory(root, "raw", ids), videoInventory(root, "mp4", ids)]);
  requireValue(raw.size === ids.size, "A held-out clip is missing its raw video.");
  return { relativeManifest, manifestDigest: digest, paths: [relativeManifest, ...raw.values(), ...mp4.values()].sort() };
}

function parseSeal(text) {
  const [header, gitLine, manifestLine, ...lines] = text.trimEnd().split(/\r?\n/u);
  const head = gitLine?.match(/^# git ([a-f0-9]{40})$/u)?.[1];
  const manifest = manifestLine?.match(/^# manifest (.+)$/u)?.[1];
  requireValue(header === sealHeader && head && manifest, "Invalid held-out seal header.");
  const entries = new Map();
  for (const line of lines) {
    const [hash, separator, path] = [line.slice(0, 64), line.slice(64, 66), line.slice(66)];
    requireValue(fileSha.test(hash) && separator === "  " && path && !entries.has(path), "Invalid or duplicate held-out seal entry.");
    entries.set(path, hash);
  }
  return { head, manifest, entries };
}

export async function verifyLock(file, directory, load, { manifestPath, manifestDigest, requireClean = false } = {}) {
  const root = resolve(directory);
  requireValue((await fileInfo(file))?.isFile(), "The held-out seal must be a regular file.");
  const seal = parseSeal(await readFile(file, "utf8"));
  const sealedManifest = await rootedPath(root, seal.manifest);
  requireValue(!manifestPath || subpath(root, resolve(manifestPath)) === seal.manifest, "The seal belongs to a different manifest.");
  const head = await gitState(requireClean);
  requireValue(seal.head === head, "The held-out seal records a different Git commit.");
  const current = await inventory(root, sealedManifest, load);
  requireValue(!manifestDigest || manifestDigest === current.manifestDigest, "The held-out manifest changed during preflight.");
  const sealedPaths = [...seal.entries.keys()];
  requireValue(current.paths.length === sealedPaths.length &&
    current.paths.every((path, index) => path === sealedPaths[index]), "The held-out inventory differs from the seal.");
  for (const [index, path] of current.paths.entries()) {
    const hash = path === current.relativeManifest ? current.manifestDigest : await fileDigest(await rootedPath(root, path));
    requireValue(hash === seal.entries.get(path), `Held-out checksum mismatch at entry ${index + 1}.`);
  }
  return seal;
}

export async function requireHeldOutSeal(cases, values, manifestDigest, load) {
  const containsHeldOut = cases.some(entry => entry.split === "held-out");
  if (!containsHeldOut) return null;
  requireValue(values["allow-held-out"] && values["verify-lock"] && values["video-root"],
    "Held-out cases require --allow-held-out, --verify-lock, and --video-root.");
  return verifyLock(resolve(values["verify-lock"]), resolve(values["video-root"], "held-out"), load,
    { manifestPath: values.manifest, manifestDigest });
}

async function main() {
  const { values } = parseArgs({ options: {
    create: { type: "boolean" }, verify: { type: "boolean" }, dir: { type: "string" }, manifest: { type: "string" },
    out: { type: "string" }, file: { type: "string" }, "require-clean": { type: "boolean" },
  } });
  const { create, verify, dir, manifest, out, file, "require-clean": requireClean } = values;
  requireValue(dir && (create && !verify && manifest && out && !file || verify && !create && file && !manifest && !out),
    "Use --create --dir <dir> --manifest <path> --out <path> or --verify --file <path> --dir <dir>.");
  await withBenchmarkModules(async load => {
    if (verify) {
      const { entries } = await verifyLock(resolve(file), dir, load, { requireClean });
      console.log(`Verified ${entries.size} held-out checksums and the Git commit.`);
      return;
    }
    const output = resolve(out);
    if (await fileInfo(output)) throw new CliError("Seal output already exists. Choose a new path.");
    const root = resolve(dir);
    const head = await gitState(requireClean);
    const { relativeManifest, manifestDigest, paths } = await inventory(root, resolve(manifest), load);
    const lines = [sealHeader, `# git ${head}`, `# manifest ${relativeManifest}`];
    for (const path of paths) {
      const hash = path === relativeManifest ? manifestDigest : await fileDigest(await rootedPath(root, path));
      lines.push(`${hash}  ${path}`);
    }
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, `${lines.join("\n")}\n`, { flag: "wx" });
    console.log(`Sealed ${paths.length} held-out inputs and the Git commit.`);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Held-out lock");
