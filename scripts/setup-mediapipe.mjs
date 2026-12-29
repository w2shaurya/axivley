/**
 * Prepares Axivley's pinned MediaPipe runtime and verifies the local pose model before development
 * or build.
 */

import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const installed = join(root, "node_modules", "@mediapipe", "tasks-vision");
const output = join(root, "public", "mediapipe");
const wasm = join(output, "wasm");
const models = join(output, "models");
const name = "pose_landmarker_full.task";
const source = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/" + name;
const modelBytes = 9_398_198;
const modelSha = "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const dependency = JSON.parse(await readFile(join(installed, "package.json"), "utf8"));
if (dependency.version !== manifest.dependencies["@mediapipe/tasks-vision"]) {
  throw new Error("The installed MediaPipe version does not match the exact package pin.");
}

await mkdir(wasm, { recursive: true });
await mkdir(models, { recursive: true });
const names = await readdir(join(installed, "wasm"));
const runtimeFiles = names.filter((file) => /^vision_wasm_.*\.(?:js|wasm)$/.test(file));
for (const suffix of ["internal", "module_internal", "nosimd_internal"]) {
  for (const extension of ["js", "wasm"]) {
    if (!runtimeFiles.includes(`vision_wasm_${suffix}.${extension}`)) {
      throw new Error(`Missing MediaPipe runtime variant: ${suffix}.${extension}`);
    }
  }
}
for (const file of runtimeFiles) {
  const from = join(installed, "wasm", file);
  const to = join(wasm, file);
  await copyFile(from, to);
  const copied = await readFile(to);
  if (sha256(await readFile(from)) !== sha256(copied)) {
    throw new Error(`MediaPipe copy verification failed: ${file}`);
  }
  console.log(`wasm/${file}  ${copied.length} bytes`);
}

const target = join(models, name);
const cached = await readFile(target).catch((error) => {
  if (error.code !== "ENOENT") throw error;
});
const response = cached ? null : await fetch(source, {
  signal: AbortSignal.timeout(60_000),
});
if (response && !response.ok) throw new Error(`Model download returned HTTP ${response.status}.`);
const model = cached ?? Buffer.from(await response.arrayBuffer());
if (model.length !== modelBytes || sha256(model) !== modelSha) {
  throw new Error(`Model verification failed for models/${name}.`);
}
if (!cached) {
  const temporary = join(models, `.${name}.${process.pid}.tmp`);
  try {
    await writeFile(temporary, model, { flag: "wx" });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}
await copyFile(join(root, "third_party", "mediapipe", "LICENSE"), join(output, "LICENSE"));
await copyFile(join(root, "third_party", "mediapipe", "NOTICE"), join(output, "NOTICE"));
console.log(`MediaPipe ${dependency.version} | models/${name} | ${model.length} bytes | SHA-256 ${modelSha}`);
