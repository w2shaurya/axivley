# Axivley benchmark protocol

## 1. Recording catalog and freeze

The catalog assigns recordings before capture and analysis. Development is for debugging and checking annotation definitions. Tuning is for comparing candidate settings. Held-out is for evaluating the locked settings. Each slot is a distinct recording. Adjoining segments, transcodes, mirrors and repeated requests from the same take stay with its original clip and split. Report the number of participants and sessions per split using aggregate counts. Multiple clips from the same participant do not establish independent participant-level validation.

Record each rep at a comfortable range. Start and finish upright for squats and with arms down for arm raises. Keep the camera stationary. Use a straight-on or profile setup when specified. The standard setup keeps the person and relevant joints in frame in even lighting. The front arm task raises the arms out to the sides. The side arm task raises the arms forward. Unless a row says otherwise, the requested protocol matches the task and camera view. The mismatch condition changes the requested camera view while keeping the recorded task. Log any deviation from the assigned condition before looking at predictions.

### Development (8 unique clips)

| ID | Movement or task | Actual view | Requested protocol | Condition |
| --- | --- | --- | --- | --- |
| `SQ_FRONT_DEV_01` | Squat | Front | `squat-front` | Standard front |
| `SQ_SIDE_DEV_01` | Squat | Side | `squat-side` | Standard side |
| `SQ_OBLIQUE_DEV_01` | Squat | Oblique | `squat-front` | Deliberately diagonal view |
| `SQ_VARIED_DEV_01` | Squat | Front | `squat-front` | One complete rep |
| `AR_FRONT_DEV_01` | Arms out to the sides | Front | `raise-front` | Standard front |
| `AR_SIDE_DEV_01` | Forward arm raise | Side | `raise-side` | Standard side |
| `SQ_CROP_DEV_01` | Squat | Front | `squat-front` | Ankle leaves the frame |
| `AR_MISMATCH_DEV_01` | Forward arm raise | Side | `raise-front` | Incorrect requested view |

### Tuning (16 unique clips)

For each number use `SQ_TUNE_NN` for a squat and `AR_TUNE_NN` for an arm raise. Arm tasks follow the actual view.

| Number | Condition | Actual view | Squat request | Arm request |
| --- | --- | --- | --- | --- |
| 01 | Standard front | Front | `squat-front` | `raise-front` |
| 02 | Standard side | Side | `squat-side` | `raise-side` |
| 03 | Slower tempo | Front | `squat-front` | `raise-front` |
| 04 | Faster comfortable tempo | Side | `squat-side` | `raise-side` |
| 05 | Lower camera | Front | `squat-front` | `raise-front` |
| 06 | Higher camera | Side | `squat-side` | `raise-side` |
| 07 | Required landmark cropped | Front | `squat-front` | `raise-front` |
| 08 | Incorrect requested view | Side | `squat-front` | `raise-front` |

### Held-out (48 unique clips)

Use the same table for `SQ_HO_NN` and `AR_HO_NN`. It assigns 24 unique clips to each movement. For paired slots the lower number is front and the higher number is side. Apply the usual matching request except at 19 and 20. Slot 19 requests side from front footage, and slot 20 requests front from side footage.

| Numbers | Actual view | Condition |
| --- | --- | --- |
| 01–03 | Front | Standard front |
| 04–06 | Side | Standard side |
| 07–08 | Front, side | Slower tempo |
| 09–10 | Front, side | Faster comfortable tempo |
| 11–12 | Front, side | Greater camera distance |
| 13–14 | Front, side | Lower camera |
| 15–16 | Front, side | Reduced lighting |
| 17–18 | Front, side | Required landmarks cropped |
| 19–20 | Front, side | Incorrect requested view |
| 21–22 | Front, side | Varied rep counts, one and five |
| 23–24 | Front, side | Deliberate pauses at neutral between reps |

Use a natural tempo for the standard clips and aim for three reps where count is unspecified. Change only the assigned condition when feasible. For reduced light, keep the task visible to a human rater. For cropped footage, frame a relevant ankle out of view for squats or a wrist or elbow out of view for arms during part of the task. Record which joint was actually missing and when. Use an anonymized capture log for relative camera setup, device class, frame properties, and departures from the catalog. Keep raw recordings and per-capture notes private.

If the arm-raise held-out catalog is incomplete before predictions are opened, freeze the squat-only fallback of `SQ_HO_01` through `SQ_HO_24`. Report the 24-clip scope and the catalog shortfall. Keep the same squat slots and conditions. An exclusion discovered after unblinding does not trigger the fallback or a replacement.

Freeze the labeling instructions and catalog before running held-out predictions. Keep the held-out footage unavailable to anyone tuning the system. Once the reference labels are resolved, seal the annotation manifest, video inventory, and any digitization file with the evaluated Git commit and production deployment. Keep the browser attempt log with its export checksums, config and rules versions, and model identity. Record any later correction with its reason and preserve the original locked results.

### v8.6 development

Batch 2 remains the historical held-out evaluation of v8.5. For v8.6, the 12 timed Batch 2 squat clips and their 36 annotated repetitions serve as development data only. Independent evaluation of v8.6 requires fresh recordings and blind labels in Batch 2B.

The private development manifest uses `SQ_TIMING_V86_*` aliases to keep the original catalog IDs reserved for held-out scoring. Each case records its source clip ID and pose checksum. Run `node scripts/benchmark.mjs --manifest <development-manifest>` on the copied exports. Phase A (`4207702`) matched the frozen v8.5 report (`c565bb2`) on all 36 timing pairs, with no missed or extra reps. Start, bottom and end MAE were 549.0, 43.7 and 385.1 ms. Mean temporal IoU was 0.6645 and the minimum was 0.556.

Phase B used the same references to evaluate Candidate C. Score start and end against the [refined squat intervals](METHODOLOGY.md#timing-for-complete-squats). Count and bottom come from cycle confirmation. Measurements, highlights and assessment evidence use the original intervals. Phase B matched all 36 reps. Start, bottom and end MAE were 185.1, 43.7 and 138.8 ms. Mean temporal IoU was 0.8871. [Development results and limitations](VALIDATION.md#version-86-development-improvements)

### Planned Batch 2B evaluation

Use a fresh catalog for the 12 primary clips, balanced across front and side, and four supplemental challenge clips. Keep the recordings and labels out of development and tuning. Seal the new inputs and evaluated build before scoring. Report the challenge cases separately from the primary results. The historical Batch 2 catalog and report stay frozen.

## 2. Blind reference labeling

Use the original video with frame stepping and presentation timestamps relative to the clip start. Work without overlays, predictions, inferred landmarks, or threshold outputs. Record actual view and task first. Hide the requested protocol during reference event labeling, then reveal it for the expected view status and protocol labels. For a second blind timing pass, start the labeler on a separate blank manifest copy of the same catalog. Keep each saved copy private and open both passes together only at adjudication. Resolve disagreements against the original frames and keep an uncertainty or exclusion reason where the evidence stays ambiguous.

| Label | How to mark the frame |
| --- | --- |
| Start | Use the first visible departure from the upright or arms-down reference that continues into the movement. For a squat, follow the pelvis as it lowers. For arms, follow the visible upper arms in front view or the near upper arm in side view. Skip preparation or brief movement that does not lead into the cycle. |
| Bottom or peak | Use the lowest visible pelvis position in a squat. For a front arm raise, use the frame with greatest combined upper-arm elevation relative to image down, judging both arms together. For side arms use the maximum near-arm elevation. Where the arm endpoints occur apart, the bilateral rep event is one frame. Individual peaks are separate reference measurements when both are clear. |
| Plateau | A plateau is one uninterrupted interval at the visible extremum. If adjacent frames show no resolvable change, choose the middle frame of the first such interval, using the earlier of the two middle frames for even length. If uncertainty makes the whole turning point unresolvable, withhold timing. |
| Return | Use the first frame in which the person again reaches the starting upright or arms-down posture. A pause at the bottom or peak remains part of one rep. A pause after return precedes the next rep. |

Count full visible cycles, including a fast cycle if both ends are visible. A recording that starts mid-rep or ends before return contains a partial event. Record partials in the rater notes and exclude them from complete counts and timestamp arrays. Mark zero only after verifying the clip shows no complete cycle. If an occlusion, missing frames or a truncated sequence prevents a credible clip-wide total, leave the count unknown.

Decide each reference independently.

- **Count and timing.** A view that is unsuitable for a metric may still show a complete cycle. Timing requires an exhaustive set of complete events with reliable frame boundaries for that request case. Use the count alone when a rep is visible but an event time is ambiguous. Keep count and timing labels for cases that the system is expected to reject if the cycles are readable to the rater.
- **View and protocol.** Record the actual camera view from the footage. When the view is clear, label the matching request `matched`, an opposite squat request `adapted` to the observed view, and an opposite arm request `conflict` with no effective protocol. An oblique view or an ambiguous front/back arm view is `uncertain` with no effective protocol. If the footage cannot be judged, leave the expected status and effective protocol unknown.
- **Tracking quality.** Rate the visibility of the task-relevant chain independently of protocol agreement. Use `usable` when the primary chain can be followed throughout, `caution` for a brief loss or reduced clarity with the movement still trackable, and `unusable` when the necessary chain cannot be followed through a meaningful portion of the task. If only a binary judgment is defensible, record whether tracking should be accepted and omit the class. A known unsuitable view can still have usable tracking. Keep quality unknown where the file cannot be reviewed.
- **Individual 2D metrics.** Record eligibility per metric and frame. Front knee position requires the hips and the relevant knee and ankle. Front hip position needs both hips and ankles. Side knee flexion needs the same-side hip, knee and ankle. Signed trunk angles need shoulder, hip and a clear facing direction. Upper-arm elevation needs the shoulder and elbow. Torso-relative elevation also needs the hip. Front bilateral peak comparison requires reliable upper-arm measurements and both wrists visible throughout the same complete rep. Keep a valid metric when a different one is unobservable.
- **Unreadable files and exclusions.** Log failed decode, corruption, missing media and out-of-catalog takes with their stage and reason. A file the rater can open independently can still supply a reference if the benchmark browser fails. Keep every attempted file in the operational denominator. A genuinely unlabelable file contributes only to outcomes it can support. Record pre-attempt exclusions separately with reasons and leave assigned slots visible in the catalog. Keep deliberately cropped and mismatched takes in the benchmark.

For the 48-clip evaluation, time `01`, `04`, `07–10`, `23`, and `24` for each movement, for 16 preselected clips. The squat-only fallback uses those eight squat clips plus `SQ_HO_11–14`, for 12. On the full catalog, manually digitize `SQ_HO_01`, `SQ_HO_04`, `AR_HO_01`, and `AR_HO_04`. In the fallback use `SQ_HO_07` and `SQ_HO_08` in place of the arm clips. For the first complete rep, digitize the last visible neutral frame before departure, the labeled turning frame, and the first return frame. Click the relevant joints in original image pixels with origin at the top left and retain image dimensions, frame time, and anatomical side. Use the projected geometry in [METHODOLOGY.md](METHODOLOGY.md) for the manual comparison. Compare the same frame or its nearest requested sample and report the sample offset. If a preselected clip or frame cannot be labeled, record the reason and keep the planned-subset denominator.

## 3. Reference manifest

`annotations.v1` JSON is the benchmark input. The former draft CSV columns can be used in a private rater worksheet. Import event times as nonnegative integer clip milliseconds by rounding presentation time in seconds times 1,000. The pose export's duration field `durationS` is in seconds. Rep intervals must have a start before the end, a turning point inside the closed interval, and chronological order without overlap. When both count and timing are labeled, the count equals the number of reference intervals.

| Field | Meaning |
| --- | --- |
| `clipId` and `requestedProtocol` | One `clipId` identifies one recording. The pair identifies one request case and must be unique. A repeated cross-view request uses the same clip ID and pose path. Use `caseRole: "primary"` for the catalog request and `"cross-view"` for a secondary request. Legacy groups without an explicit primary use the first case with an unspecified role. |
| `posePath` | Relative path under the manifest directory. Use `null` when no pose export was produced. An empty or invalid pose export is a distinct failed input. |
| `expectedViewStatus` and `expectedEffectiveProtocol` | Provide both, using two nulls for an unfinished draft. A labeled expectation must agree with a known actual view and the requested protocol. A known blocked view uses `"uncertain"` or `"conflict"` with a null effective protocol. Legacy expectations remain readable when the actual view is unknown. `expectedMeasuredSide` and `expectedFacingDirection` are optional. |
| `completeRepCount` and `reps` | Use omitted or `null` for unknown. Use `completeRepCount: 0` to score a verified zero count and `reps: []` to score verified zero complete events. Time-labeled cases provide an array of complete event triples. The count denominator uses explicit numeric counts. Optional `countEligible: false` excludes a count even if a working count is retained. It does not suppress an independently supplied event reference. |
| `referenceQualityEligible` and `referenceQualityClass` | Optional blinded tracking labels. If only the class is supplied, `usable` and `caution` are accepted and `unusable` is rejected. An explicit binary reference is used as supplied. |
| `split`, `condition`, `actualView`, and `captureProvenance` | Use `development`, `tuning`, or `held-out` for the split. The tools accept `held_out` as an alias. Every request for a held-out catalog ID needs an explicit held-out split. The tuning runner requires an explicit development or tuning split on each case. Any stated split must agree with the catalog and the other requests for that clip. Use `front`, `side`, `oblique`, or `back` when the actual view is known. Capture provenance can include `widthPx`, `heightPx`, `durationS`, and `nominalFps`. Keep participant codes and private capture logs outside public examples and reports. |
| `tags` | Existing required v1 array. Supported values are `clean`, `opposite_view`, `uncertain_view`, `static`, and `wide_stance`. Use an empty array when none applies. |

This fictitious example shows a count and timing reference an annotator could recover even if the browser failed to produce an export.

```json
{
  "schemaVersion": "annotations.v1",
  "cases": [
    {
      "clipId": "EXAMPLE_01",
      "posePath": null,
      "requestedProtocol": "squat-side",
      "expectedEffectiveProtocol": "squat-side",
      "expectedViewStatus": "matched",
      "completeRepCount": 1,
      "reps": [{"startMs": 760, "peakOrBottomMs": 1460, "endMs": 2250}],
      "countEligible": true,
      "referenceQualityClass": "usable",
      "caseRole": "primary",
      "split": "development",
      "condition": "standard side",
      "actualView": "side",
      "captureProvenance": {"widthPx": 1080, "heightPx": 1920, "durationS": 3.5, "nominalFps": 30},
      "tags": ["clean"]
    }
  ]
}
```

## 4. Evaluation pipelines

**Browser end-to-end.** Open the raw file locally in the browser and run decode, pose inference, quality, biomechanics and assessment. Record one outcome for every attempted file and mark any secondary requests under the same clip ID. Record browser and build, model and delegate, elapsed time from opening to result or failure, model load and inference times when available, requested and decoded sampling diagnostics, detected/requested coverage, crop risk, longest gap, quality reasons, and the stage of any failure. Record the count and measurement coverage, including capture-only and count-only results. Report attempted and completed clips, request cases, and failures by stage. Report runtime with its sample count and state the browser, device class and whether runs started with cold or warm assets. Video and raw artifacts stay local.

**Offline replay.** Read the frozen `kinema.pose.v1` export and the requested protocol for each manifest case. Recompute quality before running the same analysis and assessment. The replay starts with image landmarks and the requested timestamp grid. It measures neither decoder nor inference performance. Missing or unreadable inputs remain failed cases. Unsupported metadata, malformed JSON or invalid samples also yield a failed case. An invalid manifest, an export path outside the manifest directory, or a contradiction between a valid export and its requested movement or reference times stops the run.

**Paired parity.** Compare completed browser cases against replays of their exact exports and the same requests, versions and configurations. Check whole-pose diagnostics, movement tracking class and joint support, analysis status and reasons, measured side, facing, tracking source, view and protocol, count eligibility, complete and partial event times, measurements, review evidence, recurrence and jump times. Expect exact equality after comparing equivalent data and ignoring presentation rounding and runtime. Report matching pairs, comparable pairs and all attempted pairs, with a reason for each missing pair. In development or tuning, add `--counterfactual` to `benchmark.mjs` to replay the primary export when a secondary export is missing. The report marks this use of the primary export. Official held-out secondary requests each need their own browser attempt and export.

Exercise these edge cases in the deterministic pipeline before interpreting real footage. A mid-rep start can contain an uncounted opening segment. A partial final rep stays available for replay and does not increase complete count. A valid static recording yields zero. A visible sub-500 ms cycle can count for the rater and be missed by the 8.3 detector. The decoder can return duplicate or irregular media times while the requested grid stays increasing. Duplicate timestamps in a pose export are invalid. Oblique and back-facing clips exercise view withholding, including count-only squats and ambiguous arm views.

## 5. Scoring and interpretation

Report all request cases, one primary case per unique clip, and secondary cross-view requests separately. Show denominators for each view, protocol, quality, count and timing result. The request-case totals measure system behavior across requested views. The primary totals give one observation per recording. Break down the totals by movement and split when interpreting a real run.

In 8.6, class and acceptance scoring use `trackingQualityClass` from movement tracking. Earlier runs scored the whole-pose class. The per-case `qualityStatus` and `quality` fields still describe the whole pose. A clear tracking result can coexist with an uncertain view or an unusable standing reference. Compare parity snapshots only within matching measurement and rules versions.

- **Categories.** Report the expected-by-predicted counts and exact agreement for view status and effective protocol over the labeled cases. Show valid absence of an effective protocol separately from unavailable input. Report tracking class and binary acceptance confusion where reference labels exist. Prediction accepts `usable` and `caution`, rejects `unusable`, and treats a failed input as unavailable. Quality acceptance and eligibility for a particular movement metric are distinct.
- **Counts.** Pooled exact count accuracy includes all count-eligible numeric references. Missing or failed predictions count as misses. Pooled MAE uses covered predictions only. The separate breakdown gives exact matches, completed outcomes, returned counts, and MAE with its sample count for cases expected to count and cases expected to withhold. For expected refusals, a completed result with no count is an exact match. A failed attempt stays unavailable. Known arm conflicts, uncertain arm views, and explicit count ineligibility enter the withhold group. A squat with an uncertain view can still count. Returned-count MAE in either group uses only comparisons with both a reference count and a returned count.
- **Timing.** Match complete intervals in chronological order and require strictly positive overlap. The baseline maximizes the number of matched pairs and then minimizes total absolute turning-point error. Ties favor matching and then skipping a reference before skipping a prediction when scores are otherwise equal. Report missed references and extra predictions separately. A failed prediction misses every labeled reference interval. Zero annotated events remain in the timing-case denominator. Each pair's temporal IoU is its overlap duration divided by union duration. Flag IoU below 0.50 as weak and keep the pair in the timing statistics. Report pooled mean, median and minimum IoU and the weak-pair count. For start, turning point, and end, report mean, median and maximum absolute error in ms and approximate sampled frames (`ms × sampleFps / 1000`). Also report the mean and median signed error in ms, calculated as prediction minus reference for matched pairs. Positive errors mean the predicted event came later. Approximate frames refer to the pose grid.
- **Measurements.** Summarize manual 2D digitization error by metric, unit and view, with eligible frames, measured frames, and withheld or unmatched frames. Record systematic direction and absolute error where measurement polarity is defined. Use the timing subset to inspect whether wrong or weakly matched reps are hiding poor event coverage.

### Assessment outcomes

Each report gives `outcomeTotals` for all requests, primary clips and cross-view requests. For each group, neutral observations, review observations, `withinBandNoObservation` and `applicableSuppressions` add up to `applicableRules`. The silent rules cover hip shift, front arm elevation and timing differences, and side arm trunk change. `ruleSuppressions` includes view exclusions and partial suppressions, such as a missing knee measurement when the other knee produced an observation. Both appear in the reason counts.

Each case lists observation IDs, rule inputs, suppressions and `measurementAvailability` by summary metric ID. Partial metrics with values count as available. Failed inputs contribute no measurements or rule outcomes. `failedInputsByReason` labels a missing pose path `pose_path_missing`. The original `failures` field uses `unextracted`.

For front squats, `frontSquat` records the median of eligible rep peaks, the strongest peak and the trigger for each knee and the hip. JSON retains the measured values. The hip threshold uses absolute offset. A dash marks a trigger that does not apply. An unavailable standing comparison is distinct from a measured 0 pp change. The largest hip excursion has its own timestamp.

Run `npm.cmd run benchmark -- --synthetic` to check deterministic fixtures without private files. It exits nonzero if any fixture assertion fails. A private offline run can write JSON and Markdown with `--report <stem>`. Keep those reports and all raw artifacts out of version control. Synthetic checks establish scorer behavior. The locked browser and replay evaluations measure performance against independent labels. [Threshold rationale](THRESHOLD_RATIONALE.md)

## 6. Local batch tools

Use a Git-ignored directory for footage, annotations, pose exports, seals, and reports. With `benchmarks/private` as the video root, keep the development and tuning manifest at its root and the held-out manifest under `held-out/`. Their pose paths are relative to their respective manifests.

```powershell
node scripts/init-manifest.mjs --target dev-tuning --out benchmarks/private/annotations.v1.json --preserve-existing
node scripts/import-clips.mjs --batch 1 --from $kinemaSource --dest benchmarks/private --order $kinemaOrder
node scripts/batch-extract.mjs --manifest benchmarks/private/annotations.v1.json --video-root benchmarks/private --out-log benchmarks/private/reports/browser.json --parity
node scripts/parity.mjs --manifest benchmarks/private/annotations.v1.json --browser-log benchmarks/private/reports/browser.json
```

The filming order file lists one anonymized clip ID per line. It can cover a subset of the selected batch. Check the dry-run mapping before adding `--apply`. Filename order is numeric by default, so `IMG_9.MOV` sorts before `IMG_10.MOV`. Use `--sort mtime` for distinct modification times in filming order. Import copies clips to `dev/raw/`, `tuning/raw/`, or `held-out/raw/`.

Build and start the local production server before extraction. Pass `--base-url` for a different loopback port and `--browser` to select Chrome or Edge. Use `--prefer-mp4` to check the split's `mp4/` directory before its `raw/` directory. Resume with `--skip-existing`, the same log, and the same input flags. A previous pose export without a browser snapshot remains an unpaired case. Secondary requests get their own exports beside the primary export. The reports include failed requests and distinguish missing pairs from measured disagreements.

Tune with `node scripts/tune.mjs --manifest benchmarks/private/annotations.v1.json`. A run with no eligible comparisons reports zero comparisons and exits 1.

For held-out, scaffold with `--target held-out` and import with `--batch 2`. Use `--fallback-squat-only` on both commands when the protocol's fallback applies. Complete blind labeling and put any frame-preserving MP4 alternates in place before sealing. From a clean checkout of the evaluated commit, build and start the production server.

```powershell
npm.cmd run build -- --kinema-final
npm.cmd run start -- --hostname 127.0.0.1 --port 3000
```

In another terminal, create and verify the seal, then extract and score from the same deployment. Use a fresh path for the attempt log.

```powershell
$kinemaVideoRoot = 'benchmarks/private'
$kinemaHeldRoot = Join-Path $kinemaVideoRoot 'held-out'
$kinemaHeldManifest = Join-Path $kinemaHeldRoot 'annotations.v1.json'
$kinemaDigitize = Join-Path $kinemaHeldRoot 'reference-digitization.json'
$kinemaSeal = Join-Path $kinemaHeldRoot 'inputs.sha256'
$kinemaBrowserLog = Join-Path $kinemaHeldRoot 'browser.json'
$kinemaOrigin = 'http://127.0.0.1:3000'

node scripts/lock-heldout.mjs --create --final --dir $kinemaHeldRoot --manifest $kinemaHeldManifest --out $kinemaSeal --base-url $kinemaOrigin --digitize $kinemaDigitize
node scripts/lock-heldout.mjs --verify --dir $kinemaHeldRoot --file $kinemaSeal
node scripts/batch-extract.mjs --manifest $kinemaHeldManifest --video-root $kinemaVideoRoot --out-log $kinemaBrowserLog --base-url $kinemaOrigin --splits held-out --allow-held-out --verify-lock $kinemaSeal --parity
node scripts/lock-heldout.mjs --verify --dir $kinemaHeldRoot --file $kinemaSeal --browser-log $kinemaBrowserLog
node scripts/benchmark.mjs --manifest $kinemaHeldManifest --video-root $kinemaVideoRoot --allow-held-out --verify-lock $kinemaSeal --browser-log $kinemaBrowserLog
node scripts/parity.mjs --manifest $kinemaHeldManifest --video-root $kinemaVideoRoot --allow-held-out --verify-lock $kinemaSeal --browser-log $kinemaBrowserLog
```

Omit `--digitize` when creating a final seal for count and timing only. For a rehearsal on disposable data, omit `--final`, `--base-url`, and `--digitize` to create a v1 draft seal for extraction or parity. Official scoring requires the final seal and its bound browser log. A missing, failed, skipped, or incomplete latest attempt leaves the request unavailable even when a pose export exists. Final replay checks the request and recording identity as well as the export checksum. The browser log records the selected video basename and SHA-256. Post-extraction seal verification and both scorers report the SHA-256 of the attempt log they read. Final resume retries failed or stale requests.

### Decoder diagnostics

For development or tuning, add `--decoder-diagnostics` to `scripts/batch-extract.mjs` and use a fresh attempt log. The JSON log records the requested inference time, the media clock after the seek, the callback’s presentation time and presentation minus request, all in milliseconds. The summary counts equal consecutive presentation times and samples with missing timestamps.

The paused decoder can finish a seek before Chromium delivers a frame callback. The probe uses only metadata received during that seek. A missing, late or unsupported callback leaves the presentation time and difference null. A callback reports a frame sent for presentation, so it cannot establish which pixels the model read. Inference uses the requested grid and the pose export keeps its existing format.

## 7. Blind video labeling and manual digitization

Run the labeler before extraction and before sealing held-out inputs. Use a local Chromium browser with decoded frame timestamp support and the checkout’s Node 26 runtime. The server prints its `127.0.0.1` address. It serves the selected videos and reference labels from the manifest. Pose exports, predictions, and attempt logs stay out of the labeler.

```powershell
$kinemaVideoRoot = 'benchmarks/private'
$kinemaDevManifest = Join-Path $kinemaVideoRoot 'annotations.v1.json'
$kinemaHeldManifest = Join-Path $kinemaVideoRoot 'held-out/annotations.v1.json'
$kinemaDigitize = Join-Path $kinemaVideoRoot 'held-out/reference-digitization.json'

node scripts/blind-labeler.mjs --manifest $kinemaDevManifest --video-root $kinemaVideoRoot --splits development,tuning
node scripts/blind-labeler.mjs --manifest $kinemaHeldManifest --video-root $kinemaVideoRoot --splits held-out --digitize-out $kinemaDigitize
```

The default port is 4173. Set a different one with `--port`. Development and tuning are the default splits. Use `--prefer-mp4` for frame-preserving MP4 alternates and verify that their framing and presentation times match the source before using them as reference footage. Use Space to play or pause, the arrow keys to step, and Shift with an arrow for five steps. Stepping uses the manifest’s nominal FPS or a 33.33 ms interval. Saved event times use the decoded frame’s presentation time rounded to clip milliseconds.

Mark start with S, bottom or peak with B, and end with E. P marks an incomplete cycle. U or Backspace undoes the last mark. Enter the count separately and confirm exhaustive timing before saving the event rows. Leave either reference unknown if it cannot be recovered. Use a verified zero and an empty timing table when both zero count and zero complete events are known. Reveal the requested protocol and condition after event labeling. Changing the actual view clears the previous expectation. Confirm the expected view status for the new view or leave it blank. A saved view correction also clears dependent expectations on secondary requests. Keep adjudication notes private. The case’s `blindLabeler` metadata stores private notes, partial marks, and review progress.

For the preselected digitization clips, capture the neutral, turning, and return frames defined in [Blind reference labeling](#2-blind-reference-labeling). Pick each landmark by anatomical side, zoom as needed, and click the paused frame. Use the unavailable controls to record missing landmarks or keyframes, and record the near side and facing on side views when visible. The `kinema.digitize.v1` file keeps the clip ID, labeled timestamp, original frame dimensions, and top-left image coordinates in normalized units and pixels. Keep the file under the manifest directory. Use the same `--digitize-out` when restarting to resume saved frames and clicks. Finish and save the digitization file before opening predictions. Include it with `--digitize` when creating the final seal.

```powershell
$kinemaSeal = Join-Path $kinemaVideoRoot 'held-out/inputs.sha256'
$kinemaBrowserLog = Join-Path $kinemaVideoRoot 'held-out/browser.json'
$kinemaDigitizeReport = Join-Path $kinemaVideoRoot 'held-out/digitize-score.json'
node scripts/digitize-score.mjs --digitize $kinemaDigitize --manifest $kinemaHeldManifest --out-report $kinemaDigitizeReport --allow-held-out --verify-lock $kinemaSeal --video-root $kinemaVideoRoot --browser-log $kinemaBrowserLog
```

The scorer verifies the selected digitization file against the final held-out seal and checks the latest browser attempt for each clip before opening its pose export. Unavailable attempts stay in the planned subset. A fresh `--out-report` path creates a JSON report and a Markdown table with the same stem. Omit it to print both formats to stdout. Alignment uses the nearest timestamp on the exported pose sample grid, with the earlier sample winning a tie. The report marks absolute deltas above 50 ms and gives error summaries for all measured pairs and for pairs within 50 ms. For neutral-dependent geometry, the within-50-ms summary also requires the neutral match to meet that limit.

Landmark errors are straight-line distances in normalized frame coordinates and pixels of the manual frame. The torso percentage uses the manual shoulder-to-hip length from the near side for side views and the bilateral midpoints otherwise. Projected knee flexion, trunk inclination, hip drop, frontal offsets, and arm elevation use the [documented geometry](METHODOLOGY.md) on the selected frames. Hip drop and frontal offsets use each source’s paired neutral frame. These are raw measurements from the three keyframes. Angle differences are in degrees, offsets are in percentage points, and signed error is pose minus manual. Report coverage beside the errors, including keyframes that were pending, withheld, or unmatched.
