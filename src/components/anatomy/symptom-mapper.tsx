/** Coordinates Axivley's anatomy map, regional guidance and in-memory symptom intake. */

"use client";

import Link from "next/link";
import { useLayoutEffect, useReducer, useRef, useState } from "react";
import { anatomyRegions, anatomyScope, type AnatomyMovement, type AnatomyRegion, type AnatomyView, type RegionId } from "@/lib/anatomy/regions";
import { protocolHref, protocols } from "@/lib/pose/protocols";
import { updateIntake } from "@/lib/symptoms/intake";
import { SymptomIntake } from "@/components/symptoms/symptom-intake";
import { BodyMap } from "./body-map";

type MovementFilter = "all" | AnatomyMovement;

const views = [
  { value: "front", label: "Front" },
  { value: "back", label: "Back" },
] as const;

const filters = [
  { value: "all", label: "All regions" },
  { value: "squat", label: "Squat checks" },
  { value: "arm_raise", label: "Arm Raise checks" },
] as const;

const buttonStyle = "min-h-11 cursor-pointer touch-manipulation rounded-control border border-line px-2 py-2 text-sm text-ink hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-overlay aria-pressed:border-accent aria-pressed:bg-elevated aria-pressed:font-semibold aria-pressed:underline";
const listStyle = "mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted";

/** Use the same view and movement filter for the map and its text index. */
function visibleRegions(view: AnatomyView, filter: MovementFilter) {
  return anatomyRegions.filter((region) => region.view === view && (filter === "all" || region.relatedMovements.includes(filter)));
}

/**
 * Announce the selected region and list matching video checks. Each assessment link names its
 * protocol.
 */
function RegionInspector({ region, filter }: { region: AnatomyRegion | undefined; filter: MovementFilter }) {
  const checks = region?.recommendedChecks.filter(({ protocol }) => filter === "all" || protocols[protocol].queryMovement === filter);

  return (
    <section aria-labelledby="region-inspector" className="min-w-0 rounded-panel border border-line bg-panel p-4 sm:p-6">
      <h2 id="region-inspector" tabIndex={-1} className="scroll-mt-4 font-semibold text-muted">About this area</h2>
      <p className="mt-3 border-l-2 border-caution bg-elevated px-3 py-2 text-sm leading-relaxed">{anatomyScope}</p>
      <div aria-live="polite" aria-atomic="true">
        <h3 className="mt-5 text-3xl font-semibold tracking-tight text-balance">{region?.name ?? "Choose a region"}</h3>
      </div>
      {region && (
        <>
          <p className="mt-1 text-sm text-muted">{region.anatomicalLabel}</p>
          <p className="mt-3 max-w-prose text-sm leading-relaxed">{region.overview}</p>
          <section className="mt-5 border-t border-line pt-4">
            <h4 className="font-semibold">What to check on video</h4>
            {checks?.map(({ protocol, rationale }) => (
              <div key={protocol} className="mt-3 rounded-control border border-line bg-canvas p-3">
                <h5 className="text-sm font-semibold">{protocols[protocol].label}</h5>
                <p className="mt-1 text-sm leading-relaxed text-muted">{rationale}</p>
                <ul className={listStyle}>
                  {region.movementPatternsToReview.filter((pattern) => pattern.protocol === protocol)
                    .map(({ metric, text }) => <li key={metric}>{text}</li>)}
                </ul>
                {protocol === "squat-front" && <details className="mt-2 text-sm text-muted">
                  <summary className="cursor-pointer">How to read the measurements</summary>
                  <p>Position uses % of neutral pelvic width. Change from standing uses percentage points (pp) at the measured frame.</p>
                </details>}
                <Link href={protocolHref(protocol)} prefetch={false}
                  aria-label={`Open in Assess (${protocols[protocol].label})`}
                  className="mt-3 inline-flex min-h-11 items-center rounded-control border border-accent px-3 text-sm font-medium hover:bg-elevated">
                  Open in Assess
                </Link>
              </div>
            ))}
          </section>
          <section className="mt-5 border-t border-line pt-4">
            <h4 className="font-semibold">What to notice as you move</h4>
            <ul className={listStyle}>{region.generalMovementCues.map((cue) => <li key={cue}>{cue}</li>)}</ul>
          </section>
          <section aria-labelledby="seek-care" className="mt-5 rounded-control border border-stop bg-elevated p-3">
            <h4 id="seek-care" className="font-semibold">When to seek clinical evaluation</h4>
            <ul className={listStyle}>{region.seekCareGuidance.map((guidance) => <li key={guidance}>{guidance}</li>)}</ul>
          </section>
        </>
      )}
    </section>
  );
}

/**
 * Share one selection across the map and list. Keep an active intake anchored to its region when
 * filters change and clear the draft on page exit.
 */
export function SymptomMapper() {
  const [view, setView] = useState<AnatomyView>("front");
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [selectedId, setSelectedId] = useState<RegionId | undefined>("anterior-knee");
  const [intake, dispatch] = useReducer(updateIntake, { status: "idle" });
  const [pending, setPending] = useState<AnatomyRegion>();
  const confirmation = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const intakeHeading = useRef<HTMLHeadingElement>(null);
  const regions = visibleRegions(view, filter);
  const selected = anatomyRegions.find(({ id }) => id === selectedId);

  useLayoutEffect(() => {
    const clearDraft = () => {
      setPending(undefined);
      dispatch({ type: "clear" });
    };
    window.addEventListener("pagehide", clearDraft);
    return () => {
      window.removeEventListener("pagehide", clearDraft);
      clearDraft();
    };
  }, []);

  /**
   * Choose a visible fallback region only when no intake is active and the selection leaves the
   * filtered list.
   */
  function changeScope(nextView: AnatomyView, nextFilter: MovementFilter) {
    setPending(undefined);
    const nextRegions = visibleRegions(nextView, nextFilter);
    setView(nextView);
    setFilter(nextFilter);
    if (intake.status === "idle" && !nextRegions.some(({ id }) => id === selectedId)) setSelectedId(nextRegions[0]?.id);
  }

  useLayoutEffect(() => {
    if (pending) confirmation.current?.focus();
  }, [pending]);

  /**
   * Ask before replacing a draft with answers. Remember focus so canceling the switch can return
   * to the original control.
   */
  function selectRegion(id: RegionId) {
    const region = anatomyRegions.find(item => item.id === id);
    if (!region) return;
    if (intake.status !== "idle" && intake.region.id !== id && Object.values(intake.answers).some(answer => answer?.length)) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPending(region);
      return;
    }
    setPending(undefined);
    setSelectedId(id);
    if (intake.status !== "idle" && intake.region.id !== id) dispatch({ type: "start", region });
  }

  return (
    <div data-private-screen className="grid items-start gap-5 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <section aria-labelledby="choose-region" className="min-w-0 rounded-panel border border-line bg-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 id="choose-region" className="font-semibold">Choose a region</h2>
          <a href="#region-inspector" className="inline-flex min-h-11 items-center px-1 text-sm text-ink underline decoration-accent underline-offset-4 hover:decoration-overlay lg:hidden">Region details</a>
        </div>
        <fieldset className="mt-3 min-w-0">
          <legend className="sr-only">Body view</legend>
          <div className="grid grid-cols-2 gap-2">
            {views.map(({ value, label }) => (
              <button key={value} type="button" className={buttonStyle} aria-pressed={value === view} onClick={() => changeScope(value, filter)}>{label}</button>
            ))}
          </div>
        </fieldset>
        <fieldset className="mt-3 min-w-0">
          <legend className="sr-only">Filter by movement</legend>
          <div className="grid grid-cols-3 gap-2">
            {filters.map(({ value, label }) => (
              <button key={value} type="button" className={buttonStyle} aria-pressed={value === filter} onClick={() => changeScope(view, value)}>{label}</button>
            ))}
          </div>
        </fieldset>
        {pending && (
          <div ref={confirmation} role="group" aria-labelledby="switch-area" tabIndex={-1}
            className="mt-4 grid gap-3 rounded-control border border-caution p-3 focus-visible:outline-2 focus-visible:outline-accent">
            <p id="switch-area">Switch to {pending.name}? This clears your answers and any note for {selected?.name}.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={buttonStyle} onClick={() => {
                setPending(undefined);
                previousFocus.current?.focus();
              }}>Keep my answers</button>
              <button type="button" className={buttonStyle} onClick={() => {
                setSelectedId(pending.id);
                dispatch({ type: "start", region: pending });
                setPending(undefined);
                intakeHeading.current?.focus();
              }}>Switch area</button>
            </div>
          </div>
        )}
        <div className="mt-4 rounded-control border border-line bg-canvas py-2">
          <BodyMap view={view} regions={regions} selectedId={selectedId} onSelect={selectRegion} />
        </div>
        <div role="group" aria-labelledby="region-index" className="mt-4">
          <h3 id="region-index" className="text-sm font-semibold">Find a body area</h3>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {regions.map(({ id, name }) => (
              <li key={id} className="min-w-0">
                <button type="button" className={`${buttonStyle} h-full w-full text-left`} aria-pressed={selectedId === id} onClick={() => selectRegion(id)}>{name}</button>
              </li>
            ))}
          </ul>
        </div>
        <button type="button" className={`mt-3 lg:hidden ${buttonStyle}`} onClick={() => intakeHeading.current?.focus()}>
          Describe your symptoms
        </button>
      </section>
      <div className="grid min-w-0 gap-5">
        <SymptomIntake state={intake} region={selected} dispatch={dispatch} heading={intakeHeading} />
        <RegionInspector region={selected} filter={filter} />
      </div>
    </div>
  );
}
