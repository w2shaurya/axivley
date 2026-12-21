import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkOutputs, poseFile, primaryPaths, reportPath, writeReports } from "./attempt-log.mjs";
import { fileInfo, isMain, readJson, readManifest, requireValue, runCli } from "./benchmark-files.mjs";
import { withNativeBenchmarkModules } from "./benchmark-native.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";

async function readPose(path, entry, reference, parsePoseExport) {
  if (!path) return "pose_path_missing";
  let info, value;
  try {
    info = await fileInfo(path);
    if (!info) return "pose_missing";
    if (!info.isFile()) return "pose_unreadable";
    ({ value } = await readJson(path));
  } catch (error) {
    return error instanceof SyntaxError ? "pose_invalid" : "pose_unreadable";
  }
  let pose;
  try {
    pose = parsePoseExport(value);
  } catch {
    return "pose_invalid";
  }
  const requestedView = entry.requestedProtocol.endsWith("-side") ? "side" : "front";
  return pose.clip.movement === reference.movement && pose.clip.requestedView === requestedView ? pose : "pose_mismatch";
}

function selectReferences(input, cases, schema) {
  const primary = primaryPaths(cases);
  const byId = new Map(cases.filter(entry => primary.get(entry.clipId) === entry.requestedProtocol)
    .map(entry => [entry.clipId, entry]));
  const heldOut = [...byId.values()].filter(entry => entry.split === "held-out");
  const planned = heldOut.length ? schema.digitizationClips(heldOut.length === 24) : input.clips.map(clip => clip.clipId);
  const submitted = new Map(input.clips.map(clip => [clip.clipId, clip]));
  requireValue(input.clips.every(clip => planned.includes(clip.clipId)), "Digitization includes a clip outside the planned subset.");
  return planned.map(clipId => {
    const entry = byId.get(clipId);
    requireValue(entry, "A digitized clip is missing from the manifest.");
    const movement = entry.requestedProtocol.startsWith("squat-") ? "squat" : "arm-raise";
    const clip = submitted.get(clipId) ?? { clipId, movement, actualView: entry.actualView ?? "unknown",
      measuredSide: null, facingDirection: null, frames: schema.keyframes.map(label => ({ label, status: "pending" })) };
    requireValue(clip.movement === movement && (!entry.actualView || clip.actualView === entry.actualView),
      "Digitization metadata disagrees with the manifest.");
    return { clip, entry };
  });
}

async function reportOutput(value, inputs) {
  if (value === undefined) return null;
  const output = reportPath(value);
  const destinations = [output, output.replace(/\.json$/iu, ".md")];
  const existing = await Promise.all(destinations.map(fileInfo));
  requireValue(existing.every(info => !info), "Choose a fresh JSON and Markdown report pair.");
  requireValue(!inputs.filter(Boolean).some(path => destinations.some(dest => dest.toLowerCase() === resolve(path).toLowerCase())),
    "Choose an output separate from benchmark inputs.");
  await checkOutputs(output);
  return output;
}

async function main() {
  const { values } = parseArgs({ options: {
    digitize: { type: "string" }, manifest: { type: "string" }, "out-report": { type: "string" },
    "allow-held-out": { type: "boolean" }, "verify-lock": { type: "string" }, "video-root": { type: "string" },
  } });
  requireValue(values.digitize && values.manifest, "Use --digitize <path.json> and --manifest <path>.");
  await withNativeBenchmarkModules(async load => {
    const manifestPath = resolve(values.manifest);
    const { manifest, digest } = await readManifest(manifestPath, load);
    await requireHeldOutSeal(manifest.cases, values, digest, load);
    const [schema, scoring, { parsePoseExport }] = await Promise.all([load("digitize-reference"), load("digitize"), load("readPose")]);
    let input;
    try {
      input = schema.parseDigitization((await readJson(resolve(values.digitize))).value);
    } catch {
      requireValue(false, "Could not read a valid kinema.digitize.v1 file.");
    }
    const jobs = selectReferences(input, manifest.cases, schema);
    const primary = primaryPaths(manifest.cases);
    const paths = await Promise.all(jobs.map(({ entry }) => poseFile(manifestPath, entry, primary)));
    const output = await reportOutput(values["out-report"], [manifestPath, values.digitize, values["verify-lock"], ...paths]);
    const clips = [];
    for (const [index, { clip, entry }] of jobs.entries()) {
      const pose = await readPose(paths[index], entry, clip, parsePoseExport);
      clips.push(scoring.scoreDigitizedClip(clip, pose));
    }
    const report = scoring.digitizationReport(clips);
    const markdown = scoring.formatDigitizationMarkdown(report);
    if (output) {
      await mkdir(dirname(output), { recursive: true });
      await writeReports(output, report, markdown);
      console.log(`Aligned ${report.alignedFrames}/${report.plannedFrames} planned frames. ${report.over50Ms} more than 50 ms away.`);
    } else {
      process.stdout.write(`${markdown}\n\`\`\`json\n${JSON.stringify(report, null, 2)}\n\`\`\`\n`);
    }
  });
}

if (isMain(import.meta.url)) await runCli(main, "Digitization scorer");
