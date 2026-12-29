/** Copies benchmark videos into Axivley's catalog slots using an explicit filming order. */

import { constants } from "node:fs";
import { copyFile, mkdir, readFile, readdir, realpath, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { fileInfo, isMain, requireValue, rootedPath, runCli, splitDir, videoExtension, withBenchmarkModules } from "./benchmark-files.mjs";

const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
const byName = (a, b) => natural.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name === b.name ? 0 : 1);

/**
 * Match one source video to each ordered clip ID. Reject duplicate IDs, count mismatches and
 * ambiguous modification times.
 */
async function clipMapping(values, catalog) {
  const { from, dest, order, sort } = values;
  const ids = (await readFile(order, "utf8")).trim().split(/\r?\n/u).map(line => line.trim());
  const slots = new Map(catalog.map(slot => [slot.clipId, slot]));
  requireValue(ids.every(id => slots.has(id)), "Each line of --order must name a clip in the selected catalog.");
  requireValue(new Set(ids).size === ids.length, "The filming order contains a duplicate clip ID.");
  const directory = await realpath(from);
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const extension = videoExtension(entry.name);
    if (!extension) continue;
    requireValue(entry.isFile(), "The source contains a video path that is not a regular file.");
    const path = join(directory, entry.name);
    files.push({ name: entry.name, path, extension, mtimeMs: sort === "mtime" ? (await fileInfo(path)).mtimeMs : 0 });
  }
  requireValue(files.length === ids.length, `Found ${files.length} source videos for ${ids.length} ordered clip IDs.`);
  files.sort(sort === "mtime" ? (a, b) => a.mtimeMs - b.mtimeMs : byName);
  if (sort === "mtime") requireValue(files.every((file, index) => !index || file.mtimeMs !== files[index - 1].mtimeMs),
    "Source modification times tie. Use --sort name or provide distinct modification times.");
  const root = resolve(dest);
  const mapping = ids.map((id, index) => {
    const file = files[index];
    return { ...file, id, directory: `${splitDir(slots.get(id).split)}/raw`,
      target: `${id}.${file.extension === "mov" ? "MOV" : "mp4"}` };
  });
  return { root, mapping };
}

async function checkDestinations(root, mapping) {
  const rootInfo = await fileInfo(root);
  if (!rootInfo) return;
  requireValue(rootInfo.isDirectory(), "The destination root must be a real directory.");
  const cache = new Map();
  for (const { directory, id, target } of mapping) {
    const path = await rootedPath(root, `${directory}/${target}`);
    if (!cache.has(directory)) {
      const names = await readdir(join(root, directory)).catch(error => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      cache.set(directory, new Set(names.map(name => name.toLowerCase())));
    }
    requireValue(!await fileInfo(path) && !["mp4", "mov"].some(ext => cache.get(directory).has(`${id.toLowerCase()}.${ext}`)),
      `Destination already has a video for ${id}.`);
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    batch: { type: "string" }, from: { type: "string" }, dest: { type: "string" }, order: { type: "string" },
    sort: { type: "string", default: "name" }, apply: { type: "boolean" }, "fallback-squat-only": { type: "boolean" },
  } });
  const { batch, from, dest, order, sort, "fallback-squat-only": fallback } = values;
  requireValue(["1", "2"].includes(batch) && from && dest && order && ["name", "mtime"].includes(sort),
    "Use --batch 1|2 --from <dir> --dest <dir> --order <path> [--sort name|mtime].");
  requireValue(!fallback || batch === "2", "The squat-only fallback applies to batch 2.");
  await withBenchmarkModules(async load => {
    const { catalogCases } = await load("catalog");
    const { root, mapping } = await clipMapping(values, catalogCases(batch === "1" ? "dev-tuning" : "held-out", fallback));
    await checkDestinations(root, mapping);
    for (const [index, file] of mapping.entries()) {
      console.log(`${index + 1} → ${JSON.stringify(file.name)} → ${file.directory}/${file.target}`);
    }
    if (!values.apply) {
      console.log("Dry run. Pass --apply to copy.");
      return;
    }
    await mkdir(root, { recursive: true });
    await checkDestinations(root, mapping);
    const copied = [];
    try {
      for (const file of mapping) {
        const path = await rootedPath(root, `${file.directory}/${file.target}`, { createParents: true });
        await copyFile(file.path, path, constants.COPYFILE_EXCL);
        copied.push(path);
      }
    } catch (error) {
      await Promise.allSettled(copied.map(path => rm(path, { force: true })));
      throw error;
    }
    console.log(`Copied ${copied.length} clips.`);
  });
}

if (isMain(import.meta.url)) await runCli(main, "Clip import");
