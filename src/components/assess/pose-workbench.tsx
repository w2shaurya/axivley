/** Manages Axivley's local video and example sessions from selection through review and export. */

"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useContext, useEffect, useLayoutEffect, useReducer, useRef, useState, type DragEvent } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import { downloadPose } from "@/lib/benchmark/download-pose";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { loadSavedSessions } from "@/lib/history/storage";
import { armComparisonDecision } from "@/lib/investigation/arm-comparison";
import { advanceInvestigation, startInvestigation } from "@/lib/investigation/session";
import type { InvestigationState } from "@/lib/investigation/types";
import type { ExtractionProgress } from "@/lib/pose/extract-pose";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { defaultProtocolKey, protocolFromQuery, protocolKeyFor, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { realDisclosure, realSampleLabel, sampleHref, sampleKind, syntheticHref, syntheticSampleLabel } from "@/lib/sample/source";
import { validateVideoFile, videoAccept, videoBasename } from "@/lib/video/local-video";
import { SampleNavigation } from "@/components/primary-nav";
import { MovementReport } from "@/components/report/movement-report";
import { PrintControls } from "@/components/report/print-controls";
import { AnalysisReview } from "./analysis-review";
import { InvestigationPanel } from "./investigation-panel";
import { RecordingChecklist } from "./recording-checklist";
import { createReplayClock, type ReplayClock } from "./replay-clock";
import { SampleReplay } from "./sample-replay";
import { SaveSession } from "./save-session";
import { VideoReplay, type ReplayHandle } from "./video-replay";
import { buttonClass, primaryButtonClass } from "./workbench-styles";

type Example = { kind: "synthetic" } | { kind: "real-video"; url: string; timestampMs: number };
type Selection = { fileName: string; url: string };
type Complete = { status: "complete"; run: number; result: PoseExtractionResult; quality: PoseQualitySummary;
  analysis: MovementAnalysisResult; assessment: MovementAssessmentResult; investigation: InvestigationState } & (
  | { source: "local"; selection: Selection; protocolLabel: string }
  | { source: "sample"; example: Example }
);
type Session =
  | { status: "empty" }
  | { status: "loading-sample" }
  | { status: "ready"; selection: Selection }
  | { status: "extracting"; selection: Selection; progress: ExtractionProgress; started: number }
  | Complete
  | { status: "failed"; selection: Selection; message: string };

const percentage = (ratio: number) => `${Math.round(ratio * 100)}%`;

/**
 * Show completed samples and elapsed time while exposing cancellation. Keep the progress indicator
 * out of live announcements.
 */
function ExtractionStatus({ progress, started, onCancel }: { progress: ExtractionProgress; started: number; onCancel: () => void }) {
  const [now, setNow] = useState(started);
  useEffect(() => {
    const interval = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(interval);
  }, []);
  const elapsed = Math.max(now - started, progress.elapsedMs);
  const ratio = progress.total ? progress.completed / progress.total : 0;
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-2xl font-semibold text-accent tabular-nums">{percentage(ratio)}</p>
        <button type="button" onClick={onCancel} className={buttonClass}>Cancel</button>
      </div>
      <progress aria-label="Pose extraction progress" aria-live="off" id="pose-progress" max={progress.total || 1} value={progress.total ? progress.completed : undefined} className="h-2 w-full accent-accent" />
      <p className="font-mono text-xs text-muted tabular-nums">
        {progress.completed} / {progress.total || "…"} frames · {(elapsed / 1000).toFixed(1)} s
      </p>
    </div>
  );
}

/**
 * Show local tracking and inference details and export the original pose samples with their
 * quality summary.
 */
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

/** Read the protocol and optional example selector from the assessment URL for initial setup. */
export function LinkedPoseWorkbench() {
  const searchParams = useSearchParams();
  return <PoseWorkbench initialProtocolKey={protocolFromQuery(searchParams)} launchSample={sampleKind(searchParams)} />;
}

/**
 * Keep guided answers scoped to one run and share the arm comparison decision across review,
 * saving and print. Only local sessions offer History saving.
 */
function CompletedReview({ session, clock, onJump, onSetup }: {
  session: Complete;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
  onSetup: (target: "protocol" | "file") => void;
}) {
  const [investigation, dispatch] = useReducer(advanceInvestigation, session.investigation);
  const comparison = armComparisonDecision(investigation);
  const pauseNote = investigation.decision.status === "paused_for_symptoms" ? investigation.decision.note : "";
  return (
    <AnalysisReview analysis={session.analysis} assessment={session.assessment} clock={clock}
      durationMs={session.result.clip.durationS * 1000} onJump={onJump} comparison={comparison}
      movementPaused={investigation.decision.status === "paused_for_symptoms"}
      actions={<>
        {session.source === "sample" ? (
          <button type="button" className={primaryButtonClass} onClick={() => onSetup("file")}>Analyze your own video</button>
        ) : (
          <SaveSession clip={session.result.clip} quality={session.quality} analysis={session.analysis}
            assessment={session.assessment} comparison={comparison} />
        )}
        {session.source === "local" && session.assessment.status !== "assessed" &&
          <button type="button" className={buttonClass} onClick={() => onSetup("file")}>Try another recording</button>}
        {session.source === "sample" && session.example.kind === "real-video" &&
          <button type="button" className={buttonClass} onClick={() => downloadPose(session.result, session.quality)}>
            Export Timestamped JSON
          </button>}
        <PrintControls key={pauseNote} label="Print summary" noteAvailable={Boolean(pauseNote.trim())}
          document={request => <MovementReport input={{ ...session, investigation }} request={request} />} />
      </>}
      guided={<InvestigationPanel state={investigation} comparison={comparison} dispatch={dispatch}
        onJump={onJump} onSetup={onSetup} source={session.source} />}
      diagnostics={session.source === "local" && <Diagnostics {...session} />}
    />
  );
}

/**
 * Own the active session, object URL and replay clock. Start from the initial protocol or example
 * and discard stale async results when the session changes.
 */
export function PoseWorkbench({ initialProtocolKey = defaultProtocolKey, launchSample = null }: {
  initialProtocolKey?: ProtocolKey; launchSample?: ReturnType<typeof sampleKind>;
}) {
  const [session, setSession] = useState<Session>({ status: launchSample ? "loading-sample" : "empty" });
  const [protocolKey, setProtocolKey] = useState(initialProtocolKey);
  const [fileError, setFileError] = useState("");
  const [replayError, setReplayError] = useState("");
  const [notice, setNotice] = useState("");
  const ownedUrl = useRef<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const runCount = useRef(0);
  const replay = useRef<ReplayHandle>(null);
  const protocolPicker = useRef<HTMLSelectElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [clock] = useState(createReplayClock);
  const setup = useRef<HTMLDetailsElement>(null);
  const replayArea = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<"protocol" | "file" | null>(null);
  const setSampleActive = useContext(SampleNavigation);
  const showingSample = session.status === "complete" && session.source === "sample";
  const example = showingSample || session.status === "loading-sample";
  const real = showingSample && session.example.kind === "real-video" ? session.example : null;
  useLayoutEffect(() => {
    setSampleActive(example);
    return () => setSampleActive(false);
  }, [example, setSampleActive]);

  /**
   * Seek through the current replay handle in milliseconds and bring the player into view when
   * needed.
   */
  const jumpToFrame = useCallback((timestampMs: number) => {
    replay.current?.seekToMs(timestampMs);
    const area = replayArea.current;
    const top = area?.getBoundingClientRect().top;
    if (top !== undefined && (top < 0 || top > window.innerHeight)) area?.scrollIntoView({ block: "start" });
  }, []);

  /** Cancel pending work, release the owned URL and reset the clock and session messages. */
  const clear = useCallback(() => {
    active.current?.abort();
    active.current = null;
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
    clock.publish(0);
    setFileError("");
    setReplayError("");
    setNotice("");
    setSession({ status: "empty" });
  }, [clock]);

  /**
   * Return focus to the requested setup control after the example has cleared and the controls
   * have mounted.
   */
  const focusSetup = useCallback((target: "protocol" | "file") => {
    if (showingSample) {
      pendingFocus.current = target;
      clear();
      return;
    }
    if (setup.current) setup.current.open = true;
    (target === "protocol" ? protocolPicker : filePicker).current?.focus();
  }, [clear, showingSample]);

  useLayoutEffect(() => {
    if (pendingFocus.current && !example) {
      focusSetup(pendingFocus.current);
      pendingFocus.current = null;
    }
  }, [example, focusSetup]);

  useLayoutEffect(() => {
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, [clear]);

  /**
   * Load the requested example on demand. Ignore canceled results and announce a synthetic
   * fallback when the video is unavailable.
   */
  const loadSample = useCallback(async (kind: "real-video" | "synthetic", fallback = false) => {
    clear();
    const controller = new AbortController();
    const run = ++runCount.current;
    active.current = controller;
    setSession({ status: "loading-sample" });
    try {
      const { loadExample } = await import("@/lib/sample/session");
      const loaded = await loadExample(run, kind, controller.signal);
      if (active.current !== controller) return;
      const { sample } = loaded;
      if (loaded.kind === "real-video") {
        const url = URL.createObjectURL(loaded.video);
        ownedUrl.current = url;
        setSession({ status: "complete", source: "sample", run, ...sample,
          example: { kind: loaded.kind, url, timestampMs: loaded.timestampMs } });
      } else {
        clock.publish(sample.evidence?.timestampMs ?? 0);
        setSession({ status: "complete", source: "sample", run, ...sample, example: { kind: "synthetic" } });
        if (fallback || loaded.kind === "fallback") setNotice("The video example is unavailable. You can explore the synthetic example here.");
      }
    } catch {
      if (active.current === controller) {
        setSession({ status: "empty" });
        setFileError("The sample could not load. Try opening it again.");
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }, [clear, clock]);

  useEffect(() => {
    if (!launchSample) return;
    const frame = requestAnimationFrame(() => {
      const url = new URL(window.location.href);
      if (sampleKind(url.searchParams) !== launchSample) {
        setSession(current => current.status === "loading-sample" ? { status: "empty" } : current);
        return;
      }
      url.searchParams.delete("sample");
      window.history.replaceState(null, "", url);
      void loadSample(launchSample);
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

  /**
   * Capture the selected protocol for the run and publish progress only while its controller is
   * active. Read History only for a flagged front knee comparison.
   */
  async function extract() {
    if (!("selection" in session) || active.current) return;
    const { selection } = session;
    const controller = new AbortController();
    const run = ++runCount.current;
    const started = performance.now();
    const { label: protocolLabel, movement, requestedView } = protocols[protocolKey];
    active.current = controller;
    setNotice("");
    setFileError("");
    setReplayError("");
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
          message: error instanceof Error ? error.message : "Analysis could not finish. Try reopening the video.",
        });
      }
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  /** Abort an active extraction and keep the selected clip ready for another attempt. */
  function cancel() {
    if (session.status !== "extracting") return;
    active.current?.abort();
    active.current = null;
    setSession({ status: "ready", selection: session.selection });
    setNotice("Analysis canceled. You can try again.");
  }

  const busy = session.status === "extracting";
  let stage = notice;
  if (session.status === "extracting") {
    stage = session.progress.completed ? "Analyzing video…" : "Preparing video…";
  } else if (session.status === "complete" && session.source === "local") {
    stage = "Movement review ready.";
  }
  const localSelection = "selection" in session ? session.selection : null;
  const { movement, requestedView } = protocols[protocolKey];
  const error = fileError || (session.status === "failed" ? session.message : replayError);
  const selectClass = "min-h-11 min-w-0 w-full rounded-control border border-line bg-canvas px-2 text-base";
  const playback = (
    <div ref={replayArea} className={session.status === "complete"
      ? "grid min-w-0 gap-2 order-1 lg:col-start-2 lg:row-start-1" : "grid min-w-0 gap-3"}>
      {real && showingSample ? (
        <VideoReplay key={session.run} ref={replay} clock={clock} url={real.url} result={session.result}
          example={{ clip: session.result.clip, timestampMs: real.timestampMs }}
          onError={message => { if (message) void loadSample("synthetic", true); }} />
      ) : showingSample ? (
        <SampleReplay front={session.assessment.frontSquat} key={session.run} ref={replay} clock={clock} result={session.result} />
      ) : session.status === "loading-sample" ? (
        <p role="status" className="rounded-panel border border-line bg-panel p-5 text-sm">Loading the example…</p>
      ) : !localSelection ? (
        <RecordingChecklist protocolKey={protocolKey} />
      ) : (
        <VideoReplay key={localSelection.url} ref={replay} clock={clock} url={localSelection.url}
          onError={setReplayError} result={session.status === "complete" ? { frames: session.result.frames } : undefined} />
      )}
      {session.status === "complete" && <p className="text-xs text-muted">Frame numbers refer to the samples shown on the timeline.</p>}
    </div>
  );
  return (
    <div data-private-screen className="grid min-w-0 gap-4">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-4xl">{example ? "Interactive example" : "Analyze a movement"}</h1>
        <p className="text-sm text-muted">{real ? realSampleLabel : showingSample ? syntheticSampleLabel :
          example ? "Front squat" : "Video stays in this browser."}</p>
      </header>
      {showingSample && <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted">
        {real && <p>{realDisclosure}</p>}
        {notice && <p role="status">{notice}</p>}
        <a className="inline-flex min-h-11 items-center text-accent underline underline-offset-4"
          href={real ? syntheticHref : sampleHref}>
          {real ? "Switch to the synthetic example" : "Switch to the real-video example"}
        </a>
      </div>}
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
        {session.status === "complete" && <CompletedReview key={session.run} session={session} clock={clock}
          onJump={jumpToFrame} onSetup={focusSetup} />}
        {!example && <details ref={setup} open={session.status !== "complete"}
          className={session.status === "complete" ? "order-3 min-w-0 lg:col-span-2" : "min-w-0"}>
          <summary className={session.status === "complete" ? "cursor-pointer py-3 font-semibold focus-visible:outline-2 focus-visible:outline-accent" : "hidden"}>
            Change video or camera angle
          </summary>
          <section aria-labelledby="clip-title" data-protocol={protocolKey}
            className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
            <h2 id="clip-title" className="text-lg font-semibold">Your video</h2>
            <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3">
              <legend className="sr-only">Movement and camera angle</legend>
              <label className="grid min-w-0 gap-1 text-sm">
                Movement
                <select ref={protocolPicker} value={movement} className={selectClass}
                  onChange={event => setProtocolKey(protocolKeyFor(event.currentTarget.value as typeof movement, requestedView))}>
                  <option value="squat">Squat</option>
                  <option value="arm-raise">Arm raise</option>
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-sm">
                Camera angle
                <select value={requestedView} className={selectClass}
                  onChange={event => setProtocolKey(protocolKeyFor(movement, event.currentTarget.value as typeof requestedView))}>
                  <option value="front">Front</option>
                  <option value="side">Side</option>
                </select>
              </label>
            </fieldset>
            <label onDragOver={event => event.preventDefault()} onDrop={drop}
              className="relative grid cursor-pointer justify-items-center gap-1 rounded-control border border-dashed border-accent bg-canvas p-4 text-center hover:bg-elevated focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
              <span className="text-lg font-semibold text-accent">Choose your video</span>
              <span id="video-formats" className="text-sm text-muted">
                <span className="hidden md:inline">Drop a file here or browse · </span>MP4, MOV or WebM
              </span>
              <input ref={filePicker} type="file" accept={videoAccept} aria-label="Choose your video" aria-describedby="video-formats"
                className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={event => {
                  select(event.currentTarget.files);
                  event.currentTarget.value = "";
                }} />
            </label>
            {localSelection && <p className="break-all font-mono text-xs text-muted">{localSelection.fileName}</p>}
            {error && <p role="alert" className="text-sm text-stop">{error}</p>}
            <div role="status" aria-live="polite" aria-atomic="true" className="empty:hidden text-sm text-muted">
              {stage}
            </div>
            {session.status === "extracting"
              ? <ExtractionStatus progress={session.progress} started={session.started} onCancel={cancel} />
              : <button type="button" onClick={extract} disabled={!localSelection} className={primaryButtonClass}>Analyze video</button>}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              {session.status !== "empty" && <button type="button" onClick={clear} className={buttonClass}>Start over</button>}
              <button type="button" onClick={() => loadSample("real-video")} className={buttonClass}>Try an example</button>
            </div>
          </section>
        </details>}
        {playback}
      </div>
    </div>
  );
}
