# Decisions

## Day 1 stack

Use Next.js App Router, TypeScript, Tailwind CSS, npm, and Vitest with React Testing Library. The [stack table](PROJECT_CONTEXT.md#pinned-stack) records the exact package versions.

Pin ESLint 9.39.5 because three plugins bundled with the generated Next.js lint config have peer ranges that end at ESLint 9. npm marks this release as unsupported. Vitest uses Vite's built-in TypeScript path resolution.

## Theme

Use one semantic token file for the shell. Components refer to roles such as surface, ink, and caution so the theme can change without touching component markup.

## Anatomy assets

Use inline front and back SVG diagrams for the anatomy mapper. The diagrams and the button index share a region selection. The local diagrams load with the mapper and support pointer and keyboard selection under the app's content security policy.

## Project-local development skills

Install `humanizer`, `frontend-design`, `vercel-react-best-practices`, and `web-design-guidelines` under `.agents/skills/` for local development. Git ignores these files. Keep general code clarity and commenting rules in `AGENTS.md` instead of adding more skills.

## Day 2 pose runtime

Pin `@mediapipe/tasks-vision` to `0.10.35`. The package supplies the six vision loader and WASM files. The inspected `1.5.0` bundle contains an external logging endpoint, so it was excluded from the local-only workbench. Startup and build setup verify the model and copy the matching runtime into the generated public directory. The browser fetches both assets from the app's origin.

| Model detail | Value |
|---|---|
| File | `pose_landmarker_full.task` |
| Variant | Full, float16, version 1 |
| Size | 9,398,198 bytes |
| SHA-256 | `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1` |
| Source | [Google's versioned model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) |
| License | [Apache-2.0, confirmed by the MediaPipe maintainer](https://github.com/google-ai-edge/mediapipe/issues/6306) |

The quality thresholds are provisional tracking checks. Visibility below 0.5 counts as low and an image margin of 2% flags possible cropping. Coverage below 80%, a detection gap of 1,000 ms or more, or no detected pose makes a clip unusable. Coverage below 95%, crop risk of at least 10%, a mean core-landmark visibility below 0.5, or a detection gap of at least 300 ms warrants review. The chosen view records the user's intent.

## Part 3A movement measurements

Keep measurement configuration `3a.1` provisional until Day 8. [Methodology](METHODOLOGY.md) defines the pixel geometry, signs, filtering and rep boundaries. Preserve the raw samples alongside the filtered traces so reviewers can inspect interpolation and smoothing.

Use the selected hip and ankle for side squats. A hidden far leg can otherwise interrupt a rep. Front squats use bilateral midpoints and the baseline left-to-right hip order to preserve anatomical signs in mirrored footage. Omit frontal knee flexion. In side view, withhold signed trunk lean when facing is unclear.

Separate counting from measurement eligibility. A squat with an unsuitable view can retain reliable event times. An arm raise needs a confirmed view because its primary trace depends on the requested movement plane. Low wrist visibility reduces confidence in a visible upper-arm measurement.

Keep partial events for replay. Summarize valid complete reps with medians and report depth variation within the recording. Synthetic fixtures verified these conventions. Calibration against real recordings remains open.

## Day 4 movement assessment

Version `4.1` keeps coaching rules separate from projected measurements. Observations name the metric, evidence and provisional rule. A failed view or tracking check leaves capture guidance, with rep timing available when the analysis can count a mismatched squat reliably. Front arm-raise height and timing comparisons use complete reps with both wrists visible. Shoulder-to-elbow elevation remains available with a confidence note when a wrist is obscured.

All three assessment states identify the feedback as educational and state the medical scope explicitly. The language test requires the exact wording in the scope field and applies the blocked language checks to the rest of the generated assessment.

Day 4 kept the Day 3 front squat medial-offset window across the full rep. Day 8 superseded this decision after comparing the wide-stance standing transitions with the eligible squat phase. [Day 8 view adaptation and knee-offset calibration](#day-8-view-adaptation-and-knee-offset-calibration)

## Day 6 local summaries

Use the versioned `kinema.history.v1` localStorage key for opt-in summaries. The workbench writes only when the user clicks Save to History. Keep frame data in the live workbench and its separate pose export. History exports and deletes the saved summaries through the same storage module.

Day 6 matched comparisons on movement, requested view, metric ID, unit, and measurement convention. Day 8 superseded requested-view grouping for adapted summaries, which now use the analyzed protocol. Report side and version changes alongside the readings. A projected angle or offset can differ because the capture conditions changed, so display numeric differences in their original units and keep observation labels separate. [Day 8 view adaptation and knee-offset calibration](#day-8-view-adaptation-and-knee-offset-calibration)

## Day 8 view adaptation and knee-offset calibration

Use a confirmed front or side view for both biomechanics and assessment. Require agreement on the two torso ratios in at least 75% of usable torso samples as well as the median and coverage checks. The selector remains the source of the movement. An uncertain view can support squat timing when the counting trace is reliable. Save adapted summaries under the analyzed protocol so History groups matching views.

Day 8 applied confirmed-view adaptation to both squats and arm raises. 8B.3 superseded automatic arm-raise adaptation when the detected view differs from the intended task. [Milestone 8B.3 arm raises and review evidence](#milestone-8b3-arm-raises-and-review-evidence)

Measure front squat knee-offset peaks in the eligible squat phase, at or above 12% filtered hip drop. This matches the existing squat-entry threshold and keeps the standing transition out of knee review. The review threshold stays at 10% of baseline pelvic width. The full knee traces remain available. Configuration and rules both use version `8.1`. The knee summary convention identifies the new measurement window so History can distinguish it from older summaries.

Run benchmarks offline from `kinema.pose.v1` exports. Keep manual references separate from predictions, and use the synthetic suite to check reproducibility without private data. The two development clips support the phase-window check. Count and timing accuracy await manual reference events. [Validation](VALIDATION.md) records the checks and remaining work.

## Milestone 8B.2 squat measurements

Use the neutral hip order to fix medial knee direction for the whole clip. It stays valid when the image is mirrored or the hip midpoint crosses an ankle. Keep the 12% filtered hip-drop cutoff for the eligible squat phase and the separate 10% pelvic-width threshold for medial knee position. Save the revised knee convention so History can distinguish it from the per-frame direction in 8.1.

Keep hip position relative to the ankle midpoint and show neutral hip alignment alongside it. Knee and hip changes use the median of observed neutral offsets and are reported in percentage points. For hip excursion, take each rep’s largest-magnitude change with its sign, then take the median across reliable complete reps. The hip review card describes the alignment at the selected frame. The version 8.1 hip offset retains its History definition.

8B.2 superseded the `SD > 4 pp` trigger for side-squat depth review. For the same finite set of depths, population standard deviation is at most half the range, so the range trigger above 8 pp already covered it. Keep both descriptive statistics and the two-rep gate. Measurement configuration and assessment rules both use `8.2`.

## Milestone 8B.3 arm raises and review evidence

Keep camera orientation separate from the intended arm plane. Preserve automatic front and side adaptation for squats. An opposite or ambiguous arm view needs task confirmation or a retake. A broad torso can appear similar in footage filmed from behind or with mirroring enabled. Front arm confirmation uses anatomical torso order and a visible nose, with ear order checked when both ears are visible.

Keep elevation from image vertical as the primary arm-raise signal. Add the angle between the upper arm and same-side torso in the projected image. These definitions allow a measurement from vertical when the hip is obscured and show how trunk position can affect the readings.

Compute recurrence from each rule’s eligible complete reps and keep the sample time that supports the review. The side-squat trunk jump uses the forward-angle peak. The side-arm trunk jump uses the near-arm peak sample where trunk change was read. Keep recurrence and jump evidence in the live workbench so `kinema.history.v1` stays readable across versions. Keep decoder-clock observations in memory and use the requested sample grid for inference and `kinema.pose.v1`.

## Milestone 8C benchmark design

Use the 8.3 source as the reference for boundaries in [Threshold rationale](THRESHOLD_RATIONALE.md). Explain the original design choices where the decision history records them. Keep provisional numeric bands descriptive while blind count, timing and manual 2D measurement evidence is collected. The NHS references below support symptom-referral wording.

Assign one primary request per recording in the analysis totals. Report all requests and cross-view requests as additional totals. Keep unavailable predictions in the accuracy denominator when a reference exists. Report count MAE with its covered-case denominator. Keep chronological overlap matching and report temporal IoU alongside event errors so a weak match remains visible.

Keep `annotations.v1` readable for existing manifests. Record blinded eligibility and quality with optional labels, and represent known missing exports explicitly. Lock recording splits, labels and checksums before opening held-out predictions. Use raw-video browser runs to measure capture and extraction outcomes, and offline replay to measure the deterministic pipeline from landmarks. Pair the two using the same export and request. [Benchmark protocol](BENCHMARK_PROTOCOL.md)

## Milestone 8E.1 guided investigation

Use the current 8.3 outputs to choose a short review for the recording. For knee position, pair the projected offset and the change from standing at the same rep and timestamp. Use their difference to show the standing reference when both readings are available. Recurrence stays per knee. Compare a saved front squat when the measurement definitions match and the person confirms a similar setup.

Before showing a flagged front-arm comparison in Assess, ask the person to confirm the movement plane and visibility. Keep the individual readings available. Editing the answers updates the live display. Save and export continue to use the source results.

End every movement path with a summary or an optional setup action. The symptom exit pauses the investigation immediately. It reuses the reviewed region guidance and keeps optional details in the current review. The symptom map opens without carrying those details.

## Milestone 8E.2a intake, reports, and sample

Keep one symptom draft per visit to the map. Skip leaves the field blank. Stop opens the answers entered so far, and Clear intake deletes the draft immediately. Browsing the map keeps the current draft until the person selects a different region. Use the existing region guidance when someone answers Yes to a screening question. The optional note is for the person’s own record.

Build the print document from the current state at the moment the person prints. Use the same arm-comparison filter as the workbench. Default both print actions to leaving notes out, with consent for one print at a time.

Use one generated front squat with three repetitions for the public demo. Run its landmarks through the 8.3 review functions and use their timestamps for replay and print evidence. The demo uses neither personal History nor local video, and its results carry the synthetic sample label. Keep evaluation freeze decisions in 8E.2b.

## Day 5 movement context

The region catalog pairs each video prompt with an existing assessment protocol and a measurement available in that camera view. The inspector describes projected movement and shows separate guidance on when to seek clinical evaluation. The anatomy selection stays in memory. Assessment links carry the movement and camera view.

The clinical-evaluation copy uses warning signs and the corresponding urgency from these NHS references. The links are here for content review.

- Knee locking, giving way, inability to bear weight, swelling, and heat with fever. [Knee pain](https://www.nhs.uk/symptoms/knee-pain/)
- Hip pain that limits activity or sleep, sudden severe pain, swelling with heat, and severe symptoms after a fall. [Hip pain in adults](https://www.nhs.uk/symptoms/hip-pain/)
- Sudden ankle symptoms, difficulty walking, and changes in sensation. [Ankle pain](https://www.nhs.uk/symptoms/foot-pain/ankle-pain/), [Foot and ankle pain](https://clch.nhs.uk/services/musculoskeletal-physiotherapy/managing-conditions/foot-and-ankle-pain)
- Sudden severe shoulder pain, marked swelling, inability to move the arm, and persistent changes in sensation. [Shoulder pain](https://www.nhs.uk/symptoms/shoulder-pain/)
- Neck pain with changes in arm sensation, walking, or hand movement. [Neck pain](https://www.nhs.uk/symptoms/neck-pain-and-stiff-neck/), [Lower back and neck](https://www.esht.nhs.uk/service/physiotherapy/where-does-it-hurt/lower-back-and-neck/)
- Back pain after a serious accident or with new loss of sensation around the genitals or anus or sudden bladder or bowel changes. [Back pain](https://www.nhs.uk/conditions/back-pain/)
- Sudden thigh pain with difficulty standing or walking, or substantial or worsening bruising and swelling. [Hamstring injury](https://www.nhs.uk/conditions/hamstring-injury/)
- One-sided calf swelling or pain, including when chest pain or shortness of breath calls for emergency care. [NHS leg pain and swelling guidance](https://www.nhs.uk/conditions/deep-vein-thrombosis-dvt/), [Lower-leg warning signs](https://www.pah.nhs.uk/resources/soft-tissue-injury-knee/)
