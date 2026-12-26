"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState, type DragEvent } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import { downloadPose } from "@/lib/benchmark/download-pose";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { loadSavedSessions } from "@/lib/history/storage";
import { armComparisonDecision } from "@/lib/investigation/arm-comparison";
import { advanceInvestigation, startInvestigation } from "@/lib/investigation/session";
import type { InvestigationState } from "@/lib/investigation/types";
import type { ExtractionProgress } from "@/lib/pose/extract-pose";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { defaultProtocolKey, protocolFromQuery, protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { hasSampleSelector, syntheticSampleLabel } from "@/lib/sample/source";
import { validateVideoFile, videoAccept, videoBasename } from "@/lib/video/local-video";
import { MovementReport } from "@/components/report/movement-report";
import { PrintControls } from "@/components/report/print-controls";
import { AnalysisReview } from "./analysis-review";
import { InvestigationPanel } from "./investigation-panel";
import { createReplayClock, type ReplayClock } from "./replay-clock";
import { SampleReplay } from "./sample-replay";
import { SaveSession } from "./save-session";
import { VideoReplay, type ReplayHandle } from "./video-replay";
import { buttonClass, primaryButtonClass } from "./workbench-styles";

type Selection = { fileName: string; url: string };
type Complete = { status: "complete"; run: number; result: PoseExtractionResult; quality: PoseQualitySummary;
  analysis: MovementAnalysisResult; assessment: MovementAssessmentResult; investigation: InvestigationState } & (
  | { source: "local"; selection: Selection; protocolLabel: string }
  | { source: "sample" }
);
type Session =
  | { status: "empty" }
  | { status: "loading-sample" }
  | { status: "ready"; selection: Selection }
  | { status: "extracting"; selection: Selection; progress: ExtractionProgress; started: number }
  | Complete
  | { status: "failed"; selection: Selection; message: string };

const percentage = (ratio: number) => `${Math.round(ratio * 100)}%`;

function ExtractionStatus({ progress, started }: { progress: ExtractionProgress; started: number }) {
  const [now, setNow] = useState(started);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(interval);
  }, []);
  const elapsed = Math.max(now - started, progress.elapsedMs);
  const ratio = progress.total ? progress.completed / progress.total : 0;
  return (
    <div className="grid gap-2 border-t border-line pt-4">
      <progress aria-label="Pose extraction progress" aria-live="off" id="pose-progress" max={progress.total || 1} value={progress.total ? progress.completed : undefined} className="h-2 w-full accent-accent" />
      <p className="font-mono text-xs text-muted tabular-nums">
        {progress.completed} / {progress.total || "…"} frames · {percentage(ratio)} · {(elapsed / 1000).toFixed(1)} s
      </p>
    </div>
  );
}

function Diagnostics({ result, quality, protocolLabel }: Extract<Complete, { source: "local" }>) {
  const { clip, model } = result;
  const tone = quality.qualityStatus === "usable" ? "text-accent" : quality.qualityStatus === "caution" ? "text-caution" : "text-stop";
  const metrics = [
    ["Pose coverage", percentage(quality.poseCoverageRatio)],
    ["Near frame edge", percentage(quality.cropRiskRatio)],
    ["Longest gap", `${quality.maxGapMs} ms`],
    ["Delegate", model.delegate],
    ["Model load", `${Math.round(model.modelLoadMs)} ms`],
    ["Inference", `${Math.round(model.inferenceMs)} ms`],
    ["Inference rate", `${model.effectiveFps.toFixed(1)} FPS`],
  ];
  if (result.timing) metrics.push(["Repeated media-clock samples", String(result.timing.repeatedMediaTimeCount)]);
  return (
    <section aria-labelledby="diagnostics-title" className="min-w-0 rounded-panel border border-line bg-panel p-5">
      <h2 id="diagnostics-title" className="font-semibold">Whole-pose tracking</h2>
      <p className={`mt-2 text-sm font-medium ${tone}`} role="status">
        {quality.qualityStatus === "usable" ? "Usable tracking" : quality.qualityStatus === "caution" ? "Review tracking" : "Unable to assess"}
      </p>
      <p className="mt-2 text-sm text-muted">
        These checks cover the whole pose. Each measurement depends on the joints it uses.
      </p>
      <p className="mt-2 text-sm text-muted">Requested view: {protocolLabel}</p>
      <p className="mt-1 font-mono text-xs text-muted tabular-nums">{clip.widthPx} × {clip.heightPx} px · {clip.sampleFps} FPS sampling</p>
      <dl className="mt-4 grid gap-2 border-y border-line py-4 text-sm">
        {metrics.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className="font-mono tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {!!quality.messages.length && (
        <ul className="my-4 list-disc space-y-1 pl-4 text-sm text-muted">
          {quality.messages.map((message) => <li key={message}>{message}</li>)}
        </ul>
      )}
      <button type="button" className={`mt-4 w-full ${primaryButtonClass}`} onClick={() => downloadPose(result, quality)}>
        Export Timestamped JSON
      </button>
    </section>
  );
}

export function LinkedPoseWorkbench() {
  const searchParams = useSearchParams();
  return <PoseWorkbench initialProtocolKey={protocolFromQuery(searchParams)} launchSample={hasSampleSelector(searchParams)} />;
}

function CompletedReview({ session, clock, onJump, onSetup }: {
  session: Complete;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
  onSetup: (target: "protocol" | "file") => void;
}) {
  const [investigation, dispatch] = useReducer(advanceInvestigation, session.investigation);
  const comparison = armComparisonDecision(investigation);
  const pauseNote = investigation.decision.status === "paused_for_symptoms" ? investigation.decision.note : "";
  return <>
    <InvestigationPanel state={investigation} comparison={comparison} dispatch={dispatch} onJump={onJump} onSetup={onSetup} source={session.source} />
    <section aria-label="Printable report" className="rounded-panel border border-line bg-panel p-4 sm:p-5">
      <PrintControls key={pauseNote} label="Print movement report" noteAvailable={Boolean(pauseNote.trim())}
        document={request => <MovementReport input={{ ...session, investigation }} request={request} />} />
    </section>
    <AnalysisReview analysis={session.analysis} assessment={session.assessment} clock={clock}
      durationMs={session.result.clip.durationS * 1000} onJump={onJump} comparison={comparison}
      movementPaused={investigation.decision.status === "paused_for_symptoms"} source={session.source} />
    {session.source === "local" && <>
      <SaveSession clip={session.result.clip} quality={session.quality} analysis={session.analysis} assessment={session.assessment}
        comparison={comparison} />
      <Diagnostics {...session} />
    </>}
  </>;
}

export function PoseWorkbench({ initialProtocolKey = defaultProtocolKey, launchSample = false }: {
  initialProtocolKey?: ProtocolKey; launchSample?: boolean;
}) {
  const [session, setSession] = useState<Session>({ status: "empty" });
  const [protocolKey, setProtocolKey] = useState(initialProtocolKey);
  const [fileError, setFileError] = useState("");
  const [notice, setNotice] = useState("");
  const ownedUrl = useRef<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const runCount = useRef(0);
  const replay = useRef<ReplayHandle>(null);
  const protocolPicker = useRef<HTMLSelectElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [clock] = useState(createReplayClock);
  const jumpToFrame = useCallback((timestampMs: number) => replay.current?.seekToMs(timestampMs), []);
  const focusSetup = useCallback((target: "protocol" | "file") =>
    (target === "protocol" ? protocolPicker : filePicker).current?.focus(), []);

  const clear = useCallback(() => {
    active.current?.abort();
    active.current = null;
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
    clock.publish(0);
    setFileError("");
    setNotice("");
    setSession({ status: "empty" });
  }, [clock]);

  useLayoutEffect(() => {
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, [clear]);

  const loadSample = useCallback(async () => {
    clear();
    const controller = new AbortController();
    const run = ++runCount.current;
    active.current = controller;
    setSession({ status: "loading-sample" });
    try {
      const { loadSampleSession } = await import("@/lib/sample/session");
      if (active.current === controller) {
        setSession({ status: "complete", source: "sample", run, ...loadSampleSession(run) });
      }
    } catch {
      if (active.current === controller) {
        setSession({ status: "empty" });
        setFileError("The sample could not load. Try opening it again.");
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [clear]);

  useEffect(() => {
    if (!launchSample) return;
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      if (!hasSampleSelector(url.searchParams)) return;
      url.searchParams.delete("sample");
      window.history.replaceState(null, "", url);
      void loadSample();
    });
    return () => cancelAnimationFrame(frame);
  }, [launchSample, loadSample]);

  function select(files: FileList | null) {
    if (!files?.length) return;
    if (files.length !== 1) {
      setFileError("Choose one video at a time.");
      return;
    }
    const file = files[0];
    try {
      validateVideoFile(file);
      const url = URL.createObjectURL(file);
      clear();
      ownedUrl.current = url;
      setSession({ status: "ready", selection: { fileName: videoBasename(file.name), url } });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "This video could not be opened.");
    }
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    select(event.dataTransfer.files);
  }

  async function extract() {
    if (!("selection" in session) || active.current) return;
    const { selection } = session;
    const controller = new AbortController();
    const run = ++runCount.current;
    const started = performance.now();
    const { label: protocolLabel, movement, requestedView } = protocols[protocolKey];
    active.current = controller;
    setNotice("");
    setSession({ status: "extracting", selection, started, progress: { completed: 0, total: 0, elapsedMs: 0 } });
    try {
      const [{ extractPose }, { reviewExtraction }] = await Promise.all([
        import("@/lib/pose/extract-pose"), import("@/lib/investigation/review-extraction"),
      ]);
      const result = await extractPose({
        ...selection, signal: controller.signal, protocol: { movement, requestedView },
        onProgress: (progress) => {
          if (active.current === controller) setSession({ status: "extracting", selection, started, progress });
        },
      });
      if (active.current === controller) {
        const { quality, analysis, assessment } = reviewExtraction(result);
        const history = assessment.observations.some(({ id, severity }) => id === "front_squat_knee_medial_offset" && severity === "review")
          ? loadSavedSessions().sessions : [];
        const investigation = startInvestigation(run, analysis, assessment, quality, history);
        setSession({ status: "complete", source: "local", run, selection, result, quality, protocolLabel, analysis, assessment, investigation });
      }
    } catch (error) {
      if (active.current === controller) {
        setSession({
          status: "failed", selection,
          message: error instanceof Error ? error.message : "Pose extraction could not finish. Try reopening the clip.",
        });
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  function cancel() {
    if (session.status !== "extracting") return;
    active.current?.abort();
    active.current = null;
    setSession({ status: "ready", selection: session.selection });
    setNotice("Extraction canceled. The video is ready to try again.");
  }

  const busy = session.status === "extracting";
  const showingSample = session.status === "complete" && session.source === "sample";
  let stage = notice;
  if (session.status === "extracting") {
    stage = session.progress.completed ? "Extracting pose…" : "Preparing pose extraction…";
  } else if (session.status === "complete" && session.source === "local") {
    stage = "Movement review ready.";
  }
  const localSelection = "selection" in session ? session.selection : null;
  return (
    <div data-private-screen className={`grid items-start gap-5 ${session.status === "complete" ? "lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.42fr)]"}`}>
      <div className="grid min-w-0 gap-3 lg:sticky lg:top-4">
        {showingSample ? (
          <SampleReplay key={session.run} ref={replay} clock={clock} result={session.result} />
        ) : session.status === "loading-sample" ? (
          <p role="status" className="rounded-panel border border-line bg-panel p-5 text-sm">Loading the synthetic sample…</p>
        ) : !localSelection ? (
          <section onDragOver={(event) => event.preventDefault()} onDrop={drop} className="grid min-h-64 place-items-center rounded-panel border border-dashed border-line bg-panel p-6 text-center">
            <div>
              <h2 className="text-xl font-semibold">No video selected</h2>
              <p className="mt-2 text-sm text-muted">Drop one MP4, MOV, or WebM here, or use the file picker.</p>
            </div>
          </section>
        ) : (
          <VideoReplay
            key={localSelection.url}
            ref={replay}
            clock={clock}
            url={localSelection.url}
            result={session.status === "complete"
              ? { frames: session.result.frames }
              : undefined}
          />
        )}
        {session.status === "complete" && <p className="text-xs text-muted">Frame numbers refer to the samples shown on the timeline.</p>}
      </div>
      <div className="grid min-w-0 gap-4">
        <section aria-labelledby="clip-title" className="grid gap-4 rounded-panel border border-line bg-panel p-5">
          <h2 id="clip-title" className="font-semibold">Local clip</h2>
          <label className="grid gap-2 text-sm">
            Movement and requested view
            <select ref={protocolPicker} value={protocolKey} disabled={busy} onChange={(event) => setProtocolKey(event.currentTarget.value as ProtocolKey)} className="min-h-11 rounded-control border border-line bg-canvas px-2 focus-visible:outline-2 focus-visible:outline-accent">
              {protocolKeys.map((key) => <option key={key} value={key}>{protocols[key].label}</option>)}
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            Video file
            <input ref={filePicker} type="file" accept={videoAccept} onChange={(event) => {
              select(event.currentTarget.files);
              event.currentTarget.value = "";
            }} className="w-full min-w-0 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent file:mr-2 file:rounded-control file:border file:border-line file:bg-canvas file:px-2 file:py-2 file:text-ink" />
          </label>
          {localSelection && <p className="break-all font-mono text-xs text-muted">{localSelection.fileName}</p>}
          {fileError && <p role="alert" className="text-sm text-stop">{fileError}</p>}
          {session.status === "failed" && <p role="alert" className="text-sm text-stop">{session.message}</p>}
          <div role="status" aria-live="polite" aria-atomic="true" className="empty:hidden text-sm text-muted">
            {stage}
          </div>
          {session.status === "extracting" && <ExtractionStatus progress={session.progress} started={session.started} />}
          <div className="flex flex-wrap gap-2">
            {busy
              ? <button type="button" onClick={cancel} className={buttonClass}>Cancel</button>
              : <button type="button" onClick={extract} disabled={!localSelection} className={primaryButtonClass}>Extract pose</button>}
            <button type="button" onClick={clear} disabled={session.status === "empty"} className={buttonClass}>Clear session</button>
          </div>
          <div className="grid justify-items-start gap-2 border-t border-line pt-3">
            {showingSample
              ? <>
                <p className="text-sm text-muted">{syntheticSampleLabel} · This demo stays out of History.</p>
                <button type="button" className={buttonClass} onClick={() => filePicker.current?.click()}>Choose your own video</button>
              </>
              : <button type="button" onClick={loadSample} disabled={session.status === "loading-sample"} className={buttonClass}>Try sample session</button>}
          </div>
        </section>
        {session.status === "complete" ? <CompletedReview key={session.run} session={session} clock={clock}
          onJump={jumpToFrame} onSetup={focusSetup} /> : null}
      </div>
    </div>
  );
}
