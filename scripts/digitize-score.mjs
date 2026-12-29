/** Scores Axivley's manual keyframe references against matching pose exports. */

import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { caseKey, checkOutputs, latestAttempts, matchesPoseRequest, poseFile, primaryPaths, readAttemptPose, readBrowserLog,
  readPoseInput, relativePoseFile, reportPath, writeReports } from "./attempt-log.mjs";
import { fileInfo, isMain, readJson, readManifest, requireValue, runCli } from "./benchmark-files.mjs";
import { withNativeBenchmarkModules } from "./benchmark-native.mjs";
import { requireHeldOutSeal } from "./lock-heldout.mjs";

/** Join manual clips to primary requests and reject conflicting reference metadata. */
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
    "allow-held-out": { type: "boolean" }, "verify-lock": { type: "string" }, "video-root": { type: "string" }, "browser-log": { type: "string" },
  } });
  requireValue(values.digitize && values.manifest, "Use --digitize <path.json> and --manifest <path>.");
  await withNativeBenchmarkModules(async load => {
    const manifestPath = resolve(values.manifest);
    const { manifest, digest } = await readManifest(manifestPath, load);
    const seal = await requireHeldOutSeal(manifest.cases, values, digest, load, { requireFinal: true, digitizePath: values.digitize });
    requireValue(seal || !values["browser-log"], "Use --browser-log with a final held-out seal.");
    const browserLog = seal ? await readBrowserLog(values["browser-log"], digest, manifest.cases, seal) : null;
    const attempts = browserLog ? latestAttempts(browserLog.log) : null;
    const [schema, scoring, { parsePoseExport }] = await Promise.all([load("digitize-reference"), load("digitize"), load("readPose")]);
    let input;
    try {
      input = seal ? seal.digitization : schema.parseDigitization((await readJson(resolve(values.digitize))).value);
    } catch {
      requireValue(false, "Could not read a valid kinema.digitize.v1 file.");
    }
    const jobs = selectReferences(input, manifest.cases, schema);
    const primary = primaryPaths(manifest.cases);
    const paths = manifest.cases.flatMap(entry => {
      const path = relativePoseFile(entry, primary);
      return path ? [resolve(dirname(manifestPath), path)] : [];
    });
    const output = await reportOutput(values["out-report"],
      [manifestPath, values.digitize, values["verify-lock"], values["browser-log"], ...paths]);
    const clips = [];
    for (const { clip, entry } of jobs) {
      const path = () => poseFile(manifestPath, entry, primary);
      const result = seal ? await readAttemptPose(entry, attempts.get(caseKey(entry)), seal, path, parsePoseExport)
        : await readPoseInput(await path(), parsePoseExport);
      const failure = result.failure === "unextracted" ? "pose_path_missing" : result.failure;
      clips.push(scoring.scoreDigitizedClip(clip, failure ??
        (matchesPoseRequest(result.pose, entry) ? result.pose : "pose_mismatch")));
    }
    const scored = scoring.digitizationReport(clips);
    const report = seal ? { ...scored, evaluation: { commit: seal.head, deployment: seal.deployment,
      attemptLogSha256: browserLog.attemptLogSha256 } } : scored;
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
