# Axivley movement measurements

Configuration `8.6` describes motion in a single video. The angles are projections onto the image plane. Percentages compare distances within the same recording. The thresholds are provisional. [Validation](VALIDATION.md) records the development checks.

## Coordinates and landmarks

`analyzePoseExtraction(extraction, quality, config?)` reads pose samples and their quality summary. It uses the requested sampling rate and increasing integer clip timestamps in milliseconds. A sample time can refer to the same source frame as the preceding sample. Extraction records the decoder’s observed media time separately. Equal consecutive readings mark repeated clock values. The decoder can also show the same source frame at different clock values.

For every point, `X = x × widthPx` and `Y = y × heightPx`. The origin is the top left. Positive X points right and positive Y points down. This conversion gives both axes the same pixel scale in portrait and landscape recordings. The engine ignores image Z and world coordinates.

| Anatomical landmark | Left index | Right index |
|---|---:|---:|
| Ear | 7 | 8 |
| Shoulder | 11 | 12 |
| Elbow | 13 | 14 |
| Wrist | 15 | 16 |
| Hip | 23 | 24 |
| Knee | 25 | 26 |
| Ankle | 27 | 28 |
| Heel | 29 | 30 |
| Foot index | 31 | 32 |

The nose is index 0. Left and right always refer to the person. An undetected frame, a missing point, nonfinite image coordinates or visibility, or visibility below 0.5 leaves a missing sample for calculations that need that point.

Distances use Euclidean pixel lengths unless the formula specifies X or Y. Midpoints average the two coordinates. For angle ABC, let `u = A − B` and `v = C − B`. The angle in degrees is `acos(clamp(dot(u,v) / (|u| × |v|), −1, 1)) × 180/π`. Vectors shorter than 0.000001 px have no direction. All inverse trigonometric results below use degrees.

## View and tracking source

For each frame with both shoulders and hips visible, divide shoulder width and hip width by the distance between the shoulder and hip midpoints. Discard degenerate torso lengths. At least 50% of all samples must contribute. Take the median of each ratio separately.

| Apparent view | Shoulder ratio | Hip ratio |
|---|---:|---:|
| Front | ≥ 0.55 | ≥ 0.35 |
| Side | ≤ 0.35 | ≤ 0.25 |

At least 75% of usable torso samples must meet both ratio thresholds for the median candidate view. A front arm raise also requires at least 75% of usable torso samples to meet all of these conditions together. Both width ratios qualify as front, the left shoulder and hip lie to image right of their right counterparts, and a visible nose lies horizontally between the shoulders. When both ears are visible, the left ear must also lie to image right of the right ear. This check treats reversed or insufficient facing evidence as ambiguous. A broad view filmed from behind can resemble mirrored front footage.

The arm protocol records the intended plane, frontal for a raise out to the sides and sagittal for a forward raise. Camera orientation comes from the torso checks. A confirmed opposite view yields `adapted` for a squat and `conflict` for an arm raise. The squat uses the detected protocol. The arm raise retains the request and withholds counting and measurements. An oblique view, low torso coverage, insufficient agreement or ambiguous arm facing yields `uncertain` and leaves the effective protocol unset.

For a confirmed side squat, score each side using the shoulder, hip, knee and ankle. For a side arm raise, include the elbow and wrist too. Sum the visibility of those landmarks across detected frames and divide by the number of detected frames times the number of landmarks. Missing, nonfinite or out-of-frame points contribute zero. The higher mean selects one anatomical side for the whole recording. A difference smaller than `Number.EPSILON` or a winning mean below 0.5 leaves `measuredSide` at `none`. The counting fallback uses only the hip and ankle.

### Movement tracking

Whole-pose diagnostics cover both shoulders, wrists, hips, knees and ankles. Analysis stops if no pose is detected, pose coverage falls below 80% or a detection gap reaches 1,000 ms. Coverage below 95%, a gap of at least 300 ms or a frame-edge warning still limit an otherwise usable recording.

For a squat, check the four joints on the selected side or all eight joints in front view. Front-view tracking still covers both sides when the count uses one leg. An uncertain view uses the hips and ankles of the counting source for timing only. The torso view check still needs both shoulders and hips.

Each required point must be inside the image with finite visibility at or above `minVisibility` (0.5). Average its visibility over detected frames as in side selection. For each point and the whole group, divide the supported sample count by all scheduled samples, including misses. A group needs all its points in the same frame. Measure each gap from the first unsupported timestamp to the next supported timestamp or the clip end. These checks use raw samples before interpolation.

Any joint mean below 0.5, simultaneous support below 95% or a group gap of at least 300 ms gives a tracking caution. A missing knee can withhold flexion while leaving a reliable hip trace for counting. A failed primary trace blocks counting. A missing standing reference blocks measurement even when tracking is clear.

For facing, compare nose X with the selected ear X and foot-index X with the selected heel X. Substitute the shoulder or ankle if the corresponding reference is missing. Each cue must span at least 5% of the selected shoulder-to-hip distance. Each frame contributes at most one vote. Conflicting cues count against agreement and frames without usable cues abstain. At least five frames must support the winning direction, with at least 75% agreement among voting and conflicting frames. Otherwise facing is unknown and signed trunk measurements remain unavailable.

## Raw and filtered traces

Each series retains its original `raw` values, `smoothed` values and `timestampsMs` on the same grid. Missing values use `null`. Interpolation and smoothing operate on scalar measurements after pixel geometry.

1. Between valid samples at times a and b, fill missing values only when `b − a ≤ 150 ms`. At time t use `v(a) + (v(b) − v(a)) × (t − a)/(b − a)`. Leave unbounded gaps and longer intervals missing.
2. Choose the odd window length nearest to `sampleFps × 367/1000`, rounding ties up with a minimum of five samples. At 30 Hz this gives 11 samples.
3. Apply a centered quadratic Savitzky–Golay fit on each uninterrupted run. For integer offsets j from `−(N−1)/2` to `(N−1)/2`, define `S2 = Σj²` and `S4 = Σj⁴`. The center estimate is the weighted sum with weights `(S4 − S2 × j²)/(N × S4 − S2²)`.
4. Keep the input to the filter wherever a complete centered window does not fit. This includes short runs and the edges next to gaps. The fit uses the regular sampling grid. Interpolation and event durations use recorded timestamps.

## Neutral reference and repetitions

Squats use hip Y. Arm raises use the mean of the two projected elevations in front view, requiring both, or the selected elevation in side view. At least 80% of the raw primary trace must be present. An `unusable` whole-pose result blocks counting and measurement.

Compute the 10th percentile of valid primary samples by linear interpolation between sorted values. Use the first 500 ms as neutral if they contain at least two valid samples, their range fits the return band and their maximum is within that band above the percentile. For this preliminary squat check the band is 5% of the median vertical hip-to-ankle span over available samples. Otherwise use samples at or below the percentile. Take medians over the selected neutral frames for the references below.

| Movement | Filtered excursion | Entry | Return |
|---|---|---:|---:|
| Squat | Hip drop from standing | ≥ 12% | ≤ 5% |
| Arm raise | Elevation above neutral | ≥ 35° | ≤ 15° |

After observing neutral, record the first sample outside the return band as the candidate start. Confirm it when excursion reaches entry. A hold stays within the same rep. The first return to the band ends the rep. Retain candidates lasting at least 500 ms. The next start must be at least 250 ms after the preceding retained end.

The maximum filtered primary value sets `peakOrBottomMs`. Values equal within 1e−9 use the middle sample of the first contiguous plateau, choosing the earlier middle sample for an even length. Arm peak values retain the absolute elevation. Each rep has a one-based index, start, peak or bottom, end and duration in ms. Duration equals end minus start.

An open qualifying rep at a gap or clip end is partial and ends at the last valid sample. Tracking must return to neutral before a new rep can start. A recording that begins mid-movement can miss that movement. Only complete reps contribute to counts and aggregate measurements.

## Squats

Use bilateral hip and ankle midpoints for front squats. Use only the selected hip and ankle for side squats. Let `Y0` be neutral hip Y and `H` the median neutral value of `ankleY − hipY`. Hip drop is `100 × (hipY − Y0)/H`. Downward motion is positive. The ankle establishes scale, so later ankle motion does not change the denominator. Missing or nonpositive standing span prevents a usable reference.

For an uncertain view, squat counting can still use bilateral midpoints when the paired hip and ankle trace meets coverage and has no gaps after short-gap interpolation. Otherwise prefer a continuously usable side, then the higher mean hip and ankle visibility. A tie with equal availability retains bilateral tracking. Keep one source for the entire recording and apply the same baseline and primary coverage checks. Return only count and timing, with `peakValue` set to `null` and no traces, highlights or metric summaries.

### Timing for complete squats

The 12% entry and 5% return thresholds confirm the squat. The 500 ms minimum duration and 250 ms spacing apply to these original times. Once the detector confirms a complete squat, Candidate C (the guarded hybrid) combines a local slope check with a test for settled standing. It can extend either end of the interval independently.

Search backward from the confirmed start and forward from the confirmed end for the first three-sample window where hip motion settles. Stop at a missing raw or filtered hip sample, a gap over 150 ms, a neighboring rep or a new excursion above 5% hip drop.

Read the window from the rep outward. Divide the first drop minus the last by elapsed seconds. Continue while this rate exceeds 2 percentage points per second. At the first slower window, require an absolute rate of at most 2, a median within 2.5 percentage points of standing and a range of at most 0.5 percentage points. The center must be at least three samples from the confirmed boundary. The drop from that boundary to the center must equal or exceed the larger of 0.5 percentage points and three times the median absolute deviation in the window.

Use the center timestamp for replay and timing comparisons. Keep the confirmed boundary if the search fails. If two reps would share a sample, restore the earlier rep’s end and the later rep’s start. Recalculate duration from the resulting times. Counts, bottom timestamps, partial reps and arm raises retain the detector’s results.

Calculate measurements and highlights on the original confirmed intervals. For example, a lateral hip shift before the confirmed start can appear in replay without changing the measured peak. The 15% hip-drop cutoff for knee measurements and the [assessment thresholds](ASSESSMENT_RULES.md) stay the same.

### Front view

Let `W` be the median neutral distance between the hips in image pixels. Let `s = sign(median(leftHipX − rightHipX))` over the same frames. This fixes anatomical direction for the clip, including mirrored footage and frames where the hip midpoint passes an ankle. A missing, nonfinite or subminimum width or horizontal separation prevents front-view measurement. The minimum length is 0.000001 px.

| Measurement | Formula and interpretation |
|---|---|
| Knee offset (`leftKneeOffset`, `rightKneeOffset`) | `K = 100 × (kneeX − ankleX) × m/W`, in `%`. Use `m = −s` for the left knee and `m = s` for the right knee. Positive is medial and negative is lateral. Each observed sample requires that leg’s knee and ankle and a usable clip-wide pelvic reference. |
| Standing knee alignment (`leftKneeNeutralAlignment`, `rightKneeNeutralAlignment`) | Median observed standing knee offset in `%`. The clip reference has no event timestamp. |
| Knee change from neutral (`leftKneeInwardChange`, `rightKneeInwardChange`) | `ΔK = K − median(K_neutral)`, in percentage points (`pp`). Positive means more medial than neutral. |
| Hip offset from ankles (`hipDisplacement`) | `D = 100 × (hipMidX − ankleMidX) × s/W`, in `%`. The hip and ankle midpoints come from the same frame, so moving the feet can change the reading. Positive is anatomical left and negative is right. |
| Neutral hip alignment (`hipNeutralAlignment`) | `median(D_neutral)`, in `%`. The same clip-wide value accompanies each rep. |
| Hip change at positional peak (`hipChangeAtOffsetPeak`) | Filtered hip change in `pp` at the exact time of each rep’s largest absolute hip offset. Positive is toward anatomical left. |
| Hip excursion from neutral (`hipLateralExcursion`) | `ΔD = D − median(D_neutral)`, in `pp`. Positive is toward anatomical left from neutral. |

Use at least two directly observed, finite samples of the corresponding raw offset on the selected neutral frames. Take a separate median for each knee and for the hip alignment. Subtract the median before interpolation and filtering, so both traces use the same neutral reference. Too few reliable neutral samples leaves the corresponding change unavailable. The absolute offset can still be measured where the required landmarks are reliable.

The eligible squat phase is the part of each rep where filtered hip drop is at least 15% of the standing hip-to-ankle span. Within that phase, take the largest signed filtered knee offset and read the change at that same frame. A missing phase or unresolved gap within it withholds that leg’s peak. Keep the full raw and filtered traces, including standing transitions. The hip-drop cutoff defines a movement phase. The separate review threshold highlights medial knee positions strictly above 10% of `W` in reliable complete reps.

Take the largest-magnitude filtered hip offset and excursion independently over the full rep, keeping each sign and timestamp. A gap anywhere in the rep after interpolation withholds the corresponding peak. Summarize available complete-rep knee peaks and hip extrema with the median. Front-view squats omit knee flexion because the frontal projection loses information about bending toward or away from the camera.

### Side view

- Projected knee flexion is `180° − angleABC(hip, knee, ankle)`. A straight leg measures 0°. Report peak flexion per rep.
- For trunk inclination, `Δ = shoulder − hip`. With `d = +1` facing image right and `d = −1` facing image left, use `d × atan2(Δx, −Δy) × 180/π`. Upright is 0°. Forward is positive and backward negative. The clip summary takes the median of the signed largest-magnitude angle from each complete rep. The review rule uses each rep’s maximum signed angle and marks the actual sample with the greatest forward inclination.
- Depth is peak hip drop per rep. For at least two complete depths D, report `max(D) − min(D)` and population standard deviation `sqrt(Σ(D − mean(D))² / n)` in percentage points. Both summaries retain the underlying per-rep depths.

## Arm raises

For each measured upper arm, let `v = elbow − shoulder`. Elevation (`leftArmElevation`, `rightArmElevation`) is `atan2(|vx|, vy) × 180/π` relative to downward image vertical. An arm pointing down measures 0°, horizontal 90° and overhead 180°. Low wrist visibility keeps that angle and records the affected timestamps in `reducedConfidenceMs`.

The torso-relative angles (`leftArmTorsoRelativeAngle`, `rightArmTorsoRelativeAngle`) use the guarded angle between `elbow − shoulder` and `hip − shoulder` on the same anatomical side. An arm pointing down along that torso line measures 0°. Pointing in the opposite direction measures 180°. A rigid rotation in the image plane preserves the angle between the two vectors. A hidden or low-visibility hip, or a vector below the minimum length, leaves a gap in the raw trace. Elevation from vertical can still use a visible shoulder and elbow. Apply the same interpolation and filtering as other traces. A gap that remains within a rep withholds its torso-relative peak.

In front view, the task is bilateral elevation in the frontal plane. Within each rep find each arm's filtered peak independently. Report left peak minus right peak in degrees and left peak time minus right peak time in milliseconds. A positive time offset means the left arm peaked later.

In side view, the task is sagittal-plane elevation of the selected arm. Report the selected arm’s elevation and torso-relative peak. The trunk summary uses the largest-magnitude departure from neutral over each rep and keeps its sign. The review uses the trunk change at the peak near-arm elevation sample. Both use the same forward-positive convention as the side squat. The side protocol measures the near arm only.

Both upper-arm readings describe image-plane motion. Shoulder blade motion, torso motion and movement toward or away from the camera can affect them. Isolating glenohumeral motion would require measuring the upper arm relative to the shoulder blade.

## Interpreting results

A valid static clip has zero completed reps. An ineligible count is `null`. Tracking cautions, reduced wrist confidence, incomplete measurements and partial reps can produce a `partial` analysis. Failed view or primary quality checks produce `unable_to_assess`. Read `countEligible` separately from the view gate and individual measurement statuses.

A remaining gap in the window used for a metric makes its peak and peak time unavailable. The clip summary is the median of available complete-rep values, except for count, standing knee and hip alignment, range and standard deviation. Missing summaries remain `null`. Charts can inspect the raw recording and navigate by clip time even when some summary values are absent.

Camera tilt, perspective, out-of-plane movement, clothing and occlusion can change the apparent ratios and angles. Visibility is a proxy for the nearer side. The lowest observed excursion may differ from neutral if the recording never reaches standing or arms-down posture. Smoothing can attenuate brief peaks or overshoot near abrupt changes. Synthetic tests check arithmetic and event handling. Real-clip count and timing accuracy are pending manual annotation. These measurements describe visible motion and provide no diagnosis, injury prediction or overall health score.
