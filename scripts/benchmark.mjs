import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { createServer } from "vite";

const privateRoot = resolve("benchmarks/private");

function within(root, target) {
  const path = relative(root, target);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function readJson(path, errorMessage) {
  try {
    return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/u, ""));
  } catch {
    throw new Error(errorMessage);
  }
}

async function readPrivateBenchmark(server, manifestPath) {
  const [{ parseAnnotationManifest }, { buildBenchmarkReport, runBenchmarkCase }] = await Promise.all([
    server.ssrLoadModule("/src/lib/benchmark/manifest.ts"), server.ssrLoadModule("/src/lib/benchmark/run.ts"),
  ]);
  const manifest = parseAnnotationManifest(await readJson(manifestPath, "Could not read the benchmark manifest. Pass --manifest or create the private annotation template."));
  const root = await realpath(dirname(manifestPath));
  const clips = [];
  const exports = new Map();
  for (const [index, entry] of manifest.cases.entries()) {
    const label = `Case ${index + 1}`;
    const resolved = resolve(root, entry.posePath);
    if (!within(root, resolved)) throw new Error(`${label} must reference a pose export below the manifest directory.`);
    if (!exports.has(resolved)) {
      const actual = await realpath(resolved).catch(() => null);
      if (!actual || !within(root, actual)) throw new Error(`${label} could not resolve a local pose export.`);
      exports.set(resolved, await readJson(actual, `${label} could not read its pose export.`));
    }
    try {
      clips.push(runBenchmarkCase(entry, exports.get(resolved)));
    } catch (error) {
      throw new Error(`${label} could not run. ${error.message}`);
    }
  }
  return buildBenchmarkReport(clips);
}

async function saveReports(stem, report, markdown) {
  const output = join(privateRoot, "reports");
  try {
    await mkdir(output, { recursive: true });
    if (await realpath(output) !== output) throw new Error("Report directory resolves elsewhere.");
    await writeFile(join(output, `${stem}.json`), `${JSON.stringify(report, null, 2)}\n`, { flag: "wx" });
    await writeFile(join(output, `${stem}.md`), markdown, { flag: "wx" });
  } catch {
    throw new Error("Could not create the private reports. Choose a new report name and check the private report directory.");
  }
}

function differsFromFixture(clip) {
  if (clip.expectedViewStatus === "conflict" && (clip.assessmentStatus !== "capture_guidance_only" ||
    clip.countEligible || clip.reps.length || clip.summaryMetrics.length || clip.reviewObservations.length ||
    Object.keys(clip.highlightCounts.bySeries).length)) return true;
  return clip.completeRepCount !== clip.expectedCount || Object.values(clip.matches).includes(false) ||
    clip.timing?.unmatchedExpected || clip.timing?.unmatchedPredicted;
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({ options: {
      synthetic: { type: "boolean" }, manifest: { type: "string" }, report: { type: "string" },
    } }));
  } catch {
    throw new Error("Use benchmark -- [--synthetic | --manifest <path>] [--report <stem>].");
  }
  if (values.synthetic && values.manifest) throw new Error("Choose either --synthetic or --manifest.");
  if (values.report !== undefined && !/^[a-z0-9][a-z0-9_-]{0,63}$/iu.test(values.report)) {
    throw new Error("Use letters, digits, underscores, or hyphens for the report name.");
  }
  const quiet = { info() {}, warn() {}, warnOnce() {}, error() {}, clearScreen() {}, hasErrorLogged() { return false; }, hasWarned: false };
  const server = await createServer({
    configFile: false, resolve: { tsconfigPaths: true }, server: { middlewareMode: true, watch: null, ws: false },
    appType: "custom", customLogger: quiet,
  });
  try {
    const report = values.synthetic
      ? (await server.ssrLoadModule("/src/lib/benchmark/synthetic.ts")).runSyntheticBenchmark()
      : await readPrivateBenchmark(server, resolve(values.manifest ?? join(privateRoot, "annotations.v1.json")));
    const { formatBenchmarkMarkdown } = await server.ssrLoadModule("/src/lib/benchmark/report.ts");
    const markdown = formatBenchmarkMarkdown(report);
    process.stdout.write(markdown);
    if (values.report) await saveReports(values.report, report, markdown);
    if (values.synthetic && report.clips.some(differsFromFixture)) {
      throw new Error("The synthetic run differed from one or more fixture expectations.");
    }
  } finally {
    await server.close();
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error && !/[\\/]|[a-z]:/iu.test(error.message)
    ? error.message : "Benchmark failed. Check the command, manifest, and local pose exports.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}
