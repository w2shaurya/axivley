"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import { downloadPose } from "@/lib/benchmark/download-pose";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import type { ExtractionProgress } from "@/lib/pose/extract-pose";
import { evaluatePoseQuality, type PoseQualitySummary } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { validateVideoFile, videoAccept, videoBasename } from "@/lib/video/local-video";
import { AnalysisReview } from "./analysis-review";
import { createReplayClock } from "./replay-clock";
import { VideoReplay, type ReplayHandle } from "./video-replay";
import { buttonClass, primaryButtonClass } from "./workbench-styles";

const protocols = {
  "squat-front": { label: "Squat — Front", movement: "squat", requestedView: "front" },
  "squat-side": { label: "Squat — Side", movement: "squat", requestedView: "side" },
  "raise-front": { label: "Arm Raise — Front", movement: "arm-raise", requestedView: "front" },
  "raise-side": { label: "Arm Raise — Side", movement: "arm-raise", requestedView: "side" },
} as const satisfies Record<string, PoseProtocol & { label: string }>;

type Selection = { fileName: string; url: string };
type Session =
  | { status: "empty" }
  | { status: "ready"; selection: Selection }
  | { status: "extracting"; selection: Selection; progress: ExtractionProgress; started: number }
  | { status: "complete"; selection: Selection; result: PoseExtractionResult; quality: PoseQualitySummary; protocolLabel: string;
    analysis: MovementAnalysisResult; assessment: MovementAssessmentResult }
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
      <label htmlFor="pose-progress" className="text-sm">
        {progress.completed ? "Extracting pose…" : "Preparing pose extraction…"}
      </label>
      <progress id="pose-progress" max={progress.total || 1} value={progress.total ? progress.completed : undefined} className="h-2 w-full accent-accent" />
      <p className="font-mono text-xs text-muted tabular-nums">
        {progress.completed} / {progress.total || "…"} frames · {percentage(ratio)} · {(elapsed / 1000).toFixed(1)} s
      </p>
    </div>
  );
}

function Diagnostics({ result, quality, protocolLabel }: Extract<Session, { status: "complete" }>) {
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
  return (
    <section aria-labelledby="diagnostics-title" className="min-w-0 rounded-panel border border-line bg-panel p-5">
      <h2 id="diagnostics-title" className="font-semibold">Tracking quality</h2>
      <p className={`mt-2 text-sm font-medium ${tone}`} role="status">
        {quality.qualityStatus === "usable" ? "Usable tracking" : quality.qualityStatus === "caution" ? "Review tracking" : "Unable to assess"}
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

export function PoseWorkbench() {
  const [session, setSession] = useState<Session>({ status: "empty" });
  const [protocolKey, setProtocolKey] = useState<keyof typeof protocols>("squat-front");
  const [fileError, setFileError] = useState("");
  const [notice, setNotice] = useState("");
  const ownedUrl = useRef<string | null>(null);
  const active = useRef<AbortController | null>(null);
  const replay = useRef<ReplayHandle>(null);
  const [clock] = useState(createReplayClock);
  const jumpToFrame = useCallback((timestampMs: number) => replay.current?.seekToMs(timestampMs), []);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
  }, []);

  function clear() {
    active.current?.abort();
    active.current = null;
    if (ownedUrl.current) URL.revokeObjectURL(ownedUrl.current);
    ownedUrl.current = null;
    clock.publish(0);
    setFileError("");
    setNotice("");
    setSession({ status: "empty" });
  }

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
    if (session.status === "empty" || active.current) return;
    const { selection } = session;
    const controller = new AbortController();
    const started = performance.now();
    const { label: protocolLabel, ...protocol } = protocols[protocolKey];
    active.current = controller;
    setNotice("");
    setSession({ status: "extracting", selection, started, progress: { completed: 0, total: 0, elapsedMs: 0 } });
    try {
      const [{ extractPose }, { analyzePoseExtraction }, { assessMovementAnalysis }] = await Promise.all([
        import("@/lib/pose/extract-pose"), import("@/lib/biomechanics/analyze"),
        import("@/lib/assessment/assess"),
      ]);
      const result = await extractPose({
        ...selection, signal: controller.signal, protocol,
        onProgress: (progress) => {
          if (active.current === controller) setSession({ status: "extracting", selection, started, progress });
        },
      });
      if (active.current === controller) {
        const quality = evaluatePoseQuality(result);
        const analysis = analyzePoseExtraction(result, quality);
        const assessment = assessMovementAnalysis(analysis, quality);
        setSession({ status: "complete", selection, result, quality, protocolLabel, analysis, assessment });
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
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Assess movement</h1>
          <p className="mt-2 text-sm text-muted">Review movement measurements alongside your video.</p>
        </div>
        <p className="text-sm text-ink"><span className="mr-2 inline-block size-2 rounded-full bg-accent" aria-hidden="true" />Video stays in this browser.</p>
      </header>
      <div className={`grid items-start gap-5 ${session.status === "complete" ? "lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]" : "lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.42fr)]"}`}>
        <div className="grid min-w-0 gap-3 lg:sticky lg:top-4">
          {session.status === "empty" ? (
            <section onDragOver={(event) => event.preventDefault()} onDrop={drop} className="grid min-h-64 place-items-center rounded-panel border border-dashed border-line bg-panel p-6 text-center">
              <div>
                <h2 className="text-xl font-semibold">No video selected</h2>
                <p className="mt-2 text-sm text-muted">Drop one MP4, MOV, or WebM here, or use the file picker.</p>
              </div>
            </section>
          ) : (
            <VideoReplay
              key={session.selection.url}
              ref={replay}
              clock={clock}
              url={session.selection.url}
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
              <select value={protocolKey} disabled={busy} onChange={(event) => setProtocolKey(event.currentTarget.value as keyof typeof protocols)} className="min-h-10 rounded-control border border-line bg-canvas px-2 focus-visible:outline-2 focus-visible:outline-accent">
                {Object.entries(protocols).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm">
              Video file
              <input type="file" accept={videoAccept} onChange={(event) => {
                select(event.currentTarget.files);
                event.currentTarget.value = "";
              }} className="w-full min-w-0 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent file:mr-2 file:rounded-control file:border file:border-line file:bg-canvas file:px-2 file:py-2 file:text-ink" />
            </label>
            {session.status !== "empty" && <p className="break-all font-mono text-xs text-muted">{session.selection.fileName}</p>}
            {fileError && <p role="alert" className="text-sm text-stop">{fileError}</p>}
            {session.status === "failed" && <p role="alert" className="text-sm text-stop">{session.message}</p>}
            <div aria-live="polite" className="empty:hidden text-sm text-muted">{notice}</div>
            {session.status === "extracting" && <ExtractionStatus progress={session.progress} started={session.started} />}
            <div className="flex flex-wrap gap-2">
              {busy
                ? <button type="button" onClick={cancel} className={buttonClass}>Cancel</button>
                : <button type="button" onClick={extract} disabled={session.status === "empty"} className={primaryButtonClass}>Extract pose</button>}
              <button type="button" onClick={clear} disabled={session.status === "empty"} className={buttonClass}>Clear session</button>
            </div>
          </section>
          {session.status === "complete" ? (
            <>
              <AnalysisReview analysis={session.analysis} assessment={session.assessment} protocolLabel={session.protocolLabel} clock={clock}
                durationMs={session.result.clip.durationS * 1000} onJump={jumpToFrame} />
              <Diagnostics {...session} />
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
