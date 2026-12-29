/** Defines Axivley's anatomy map, regional prompts and links to relevant video checks. */

import type { ProtocolKey } from "@/lib/pose/protocols";

export const anatomyScope = "This mapper provides educational anatomy and movement context only. For a medical diagnosis or treatment plan, see a qualified clinician.";

export type AnatomyView = "front" | "back";
export type AnatomyMovement = "squat" | "arm_raise";

// Names shared by a left and a right trace refer to the pair or the measured side.
type MetricsByProtocol = {
  "squat-front": "kneeOffset" | "hipDisplacement";
  "squat-side": "kneeFlexion" | "hipDrop" | "trunkInclination" | "depthRange";
  "raise-front": "peakDifference" | "peakTimingOffset";
  "raise-side": "armElevation" | "trunkChange";
};

type MovementPattern = {
  [Key in ProtocolKey]: { readonly protocol: Key; readonly metric: MetricsByProtocol[Key]; readonly text: string };
}[ProtocolKey];

type RegionContent = {
  readonly id: string;
  readonly name: string;
  readonly anatomicalLabel: string;
  readonly view: AnatomyView;
  readonly bodyGroup: "lower_body" | "trunk" | "upper_body";
  readonly relatedMovements: readonly AnatomyMovement[];
  readonly overview: string;
  readonly movementPatternsToReview: readonly MovementPattern[];
  readonly recommendedChecks: readonly { readonly protocol: ProtocolKey; readonly rationale: string }[];
  readonly generalMovementCues: readonly string[];
  readonly seekCareGuidance: readonly string[];
};

const regions = [
  {
    id: "anterior-knee", name: "Front of knee", anatomicalLabel: "Anterior knee (kneecap area)", view: "front", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "Your knees bend as you lower into a squat and straighten as you stand. Their position relative to your ankles can change as you move.",
    movementPatternsToReview: [
      { protocol: "squat-front", metric: "kneeOffset", text: "Compare each knee’s position relative to its ankle while standing and during the squat." },
      { protocol: "squat-side", metric: "kneeFlexion", text: "Compare the largest bend at the measured knee across reps. A straight leg reads 0° in this view." },
    ],
    recommendedChecks: [
      { protocol: "squat-front", rationale: "A head-on recording shows how each knee moves across the image relative to its ankle." },
      { protocol: "squat-side", rationale: "A profile shows the angle made by the hip, knee, and ankle on the measured side." },
    ],
    generalMovementCues: ["Pause at the marked frame and compare the knee’s position with standing.", "Compare reps that start from a similar stance."],
    seekCareGuidance: ["Get urgent medical advice if the knee locks, gives way, swells markedly, or cannot bear weight.", "Get urgent medical advice if the knee is hot or red and you feel feverish or unwell."],
  },
  {
    id: "lateral-hip", name: "Outer hip", anatomicalLabel: "Lateral hip", view: "front", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "As you lower and stand, your pelvis can move side to side over your feet. The front view makes that shift easier to see.",
    movementPatternsToReview: [
      { protocol: "squat-front", metric: "hipDisplacement", text: "Compare the center of your hips with the point halfway between your ankles. Check how that position differs from standing." },
      { protocol: "squat-front", metric: "kneeOffset", text: "Check each knee’s position relative to its ankle at the same frame." },
    ],
    recommendedChecks: [{ protocol: "squat-front", rationale: "A head-on recording shows where the hips sit relative to both ankles." }],
    generalMovementCues: ["Compare the hip position at the start and bottom of each rep.", "Compare the position at the marked frame with your standing position."],
    seekCareGuidance: ["See a clinician if hip pain keeps returning, interrupts sleep, or limits daily activity.", "Get urgent medical advice for sudden severe hip pain or a hip that feels hot and looks swollen."],
  },
  {
    id: "anterior-hip", name: "Front of hip and groin", anatomicalLabel: "Anterior hip and groin", view: "front", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "The angle between your thigh and trunk changes as the hips lower in a squat. From the side, you can see how the hips and upper body move together.",
    movementPatternsToReview: [
      { protocol: "squat-side", metric: "hipDrop", text: "Compare the hip drop at the bottom of each rep as a percentage of the standing hip-to-ankle span." },
      { protocol: "squat-side", metric: "trunkInclination", text: "Track how far the trunk tips forward during descent. An upright trunk reads 0°." },
    ],
    recommendedChecks: [{ protocol: "squat-side", rationale: "A profile shows how far the hips descend and how the shoulder-to-hip line tilts in the image." }],
    generalMovementCues: ["Pause the video at the bottom of each rep to compare hip position.", "Notice how the trunk angle changes between descent and ascent."],
    seekCareGuidance: ["See a clinician if pain around the hip or groin keeps returning or interferes with sleep or walking.", "Seek emergency care for severe hip pain after a fall or impact, especially if you cannot walk or bear weight."],
  },
  {
    id: "anterior-ankle-shin", name: "Front of ankle and shin", anatomicalLabel: "Anterior ankle and lower leg", view: "front", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "In a squat, the shin can tilt as the knee moves relative to the foot. Axivley uses the ankle as a reference for knee position and squat depth.",
    movementPatternsToReview: [
      { protocol: "squat-front", metric: "kneeOffset", text: "Check where each knee sits relative to its ankle at the same point in each squat." },
      { protocol: "squat-side", metric: "kneeFlexion", text: "Compare the measured knee bend at the bottom of each rep." },
      { protocol: "squat-side", metric: "hipDrop", text: "Compare how far the hip drops relative to the standing hip-to-ankle span." },
    ],
    recommendedChecks: [
      { protocol: "squat-front", rationale: "A head-on recording shows the knee and ankle positions across the image." },
      { protocol: "squat-side", rationale: "A profile shows the knee bend and vertical hip travel on the measured side." },
    ],
    generalMovementCues: ["On replay, check that the feet and ankles stay in frame.", "Compare knee position at the same point in successive reps."],
    seekCareGuidance: ["Get urgent medical advice for severe ankle pain, a change in shape, or inability to walk after a fall or twist.", "See a clinician if tingling or reduced feeling in the foot persists."],
  },
  {
    id: "anterior-shoulder", name: "Front and outer shoulder", anatomicalLabel: "Anterior and lateral shoulder", view: "front", bodyGroup: "upper_body",
    relatedMovements: ["arm_raise"],
    overview: "The upper arm moves from your side toward overhead during a raise. The shoulder and elbow landmarks show how far it lifts in the recording.",
    movementPatternsToReview: [
      { protocol: "raise-front", metric: "peakDifference", text: "Compare the highest projected angle each arm reaches, in degrees." },
      { protocol: "raise-front", metric: "peakTimingOffset", text: "See whether the arms reach their highest points together. Peak timing difference is in milliseconds." },
      { protocol: "raise-side", metric: "armElevation", text: "Follow peak elevation on the measured side. The scale starts at 0° with the arm down." },
    ],
    recommendedChecks: [
      { protocol: "raise-front", rationale: "Both upper arms are visible when they rise out to the sides, so you can compare their peaks." },
      { protocol: "raise-side", rationale: "A profile shows the measured upper arm as it lifts forward and overhead." },
    ],
    generalMovementCues: ["Compare the highest frame for each arm, even when those frames differ.", "Notice whether peak height is similar across reps."],
    seekCareGuidance: ["Get urgent medical advice for sudden severe shoulder pain, inability to lift the arm, or a marked change in shape after a fall.", "Get urgent medical advice for persistent pins and needles or loss of feeling in the arm."],
  },
  {
    id: "upper-neck-trapezius", name: "Base of neck and upper shoulders", anatomicalLabel: "Lower neck and upper trapezius", view: "front", bodyGroup: "upper_body",
    relatedMovements: ["arm_raise"],
    overview: "Your upper shoulders sit between the neck and arms. As your arms lift, you can watch their timing and how the trunk moves beneath them.",
    movementPatternsToReview: [
      { protocol: "raise-front", metric: "peakTimingOffset", text: "Compare when each upper arm reaches its highest point, in milliseconds." },
      { protocol: "raise-side", metric: "trunkChange", text: "Watch for forward or backward change in trunk angle from the arms-down position." },
    ],
    recommendedChecks: [
      { protocol: "raise-front", rationale: "A head-on recording keeps both upper arms in view for comparing peak times." },
      { protocol: "raise-side", rationale: "The shoulder-to-hip line in profile shows changes in trunk angle during the reach." },
    ],
    generalMovementCues: ["Compare the arms-down frame with the top of the reach.", "Notice whether the peaks arrive at the same point in each rep."],
    seekCareGuidance: ["See a clinician if neck symptoms come with persistent tingling or a cold feeling in the arm.", "Seek emergency care for new difficulty walking or using your hands alongside neck pain."],
  },
  {
    id: "lumbar", name: "Lower back", anatomicalLabel: "Lumbar region", view: "back", bodyGroup: "trunk",
    relatedMovements: ["squat", "arm_raise"],
    overview: "The lower back sits between the ribs and pelvis. When you squat or reach overhead, a side recording shows how the trunk as a whole changes angle.",
    movementPatternsToReview: [
      { protocol: "squat-side", metric: "trunkInclination", text: "Follow projected trunk inclination during the squat. Upright is 0° and forward is positive." },
      { protocol: "squat-side", metric: "depthRange", text: "Compare the deepest and shallowest complete reps. The depth difference is in percentage points." },
      { protocol: "raise-side", metric: "trunkChange", text: "Compare trunk angle during the raise with the arms-down reference. Backward change is negative." },
    ],
    recommendedChecks: [
      { protocol: "squat-side", rationale: "A profile shows the shoulder-to-hip line and how far the hip drops in each rep." },
      { protocol: "raise-side", rationale: "A profile shows how the trunk angle changes as the measured arm rises overhead." },
    ],
    generalMovementCues: ["Notice when the trunk angle changes most in the clip.", "Compare frames at the same point in different reps."],
    seekCareGuidance: ["Seek emergency care if back pain comes with new numbness around the genitals or anus, sudden trouble passing urine, or sudden loss of bladder or bowel control.", "Seek emergency care if back pain starts after a serious accident.", "See a clinician if back pain keeps worsening or is worse at night."],
  },
  {
    id: "posterior-hip", name: "Back of hip", anatomicalLabel: "Gluteal region", view: "back", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "The back of the hip moves with the pelvis as you sit down into a squat and stand again. Different camera angles show sideways travel and descent.",
    movementPatternsToReview: [
      { protocol: "squat-front", metric: "hipDisplacement", text: "Compare the center of your hips with the point halfway between your ankles." },
      { protocol: "squat-side", metric: "hipDrop", text: "Compare hip drop across reps as a percentage of the standing hip-to-ankle span." },
    ],
    recommendedChecks: [
      { protocol: "squat-front", rationale: "A head-on recording keeps the paired hip and ankle landmarks visible for the sideways comparison." },
      { protocol: "squat-side", rationale: "A profile gives a clear view of the hip descending and rising on the measured side." },
    ],
    generalMovementCues: ["Compare the hip position at similar depths.", "Compare hip position while standing, lowering and rising."],
    seekCareGuidance: ["See a clinician if pain around the hip keeps returning, affects sleep, or makes daily movement difficult.", "Seek emergency care for severe pain or inability to bear weight after a fall."],
  },
  {
    id: "posterior-thigh", name: "Back of thigh", anatomicalLabel: "Hamstring region", view: "back", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "The back of the thigh spans the hip and knee. Those joints change position together as you lower and stand during a squat.",
    movementPatternsToReview: [
      { protocol: "squat-side", metric: "kneeFlexion", text: "Compare projected peak knee flexion in degrees across complete reps." },
      { protocol: "squat-side", metric: "hipDrop", text: "Compare how far the hip descends in each rep." },
      { protocol: "squat-side", metric: "depthRange", text: "Check the range between the deepest and shallowest reps in percentage points." },
    ],
    recommendedChecks: [{ protocol: "squat-side", rationale: "A profile shows knee bending and vertical hip travel on the tracked side." }],
    generalMovementCues: ["Watch how the knee and hip move between the start and bottom frames.", "Compare complete reps with a similar starting stance."],
    seekCareGuidance: ["Get urgent medical advice if sudden pain at the back of the thigh makes standing or walking difficult.", "Get medical advice if bruising or swelling is extensive or getting worse."],
  },
  {
    id: "calf-achilles", name: "Calf and Achilles area", anatomicalLabel: "Posterior lower leg and Achilles tendon", view: "back", bodyGroup: "lower_body",
    relatedMovements: ["squat"],
    overview: "The calf sits behind the shin and continues toward the heel at the Achilles tendon. In a squat, the knee and hip move relative to the ankle.",
    movementPatternsToReview: [
      { protocol: "squat-side", metric: "kneeFlexion", text: "Watch the measured knee bend during descent and straighten as you stand." },
      { protocol: "squat-side", metric: "hipDrop", text: "Compare hip drop across reps using the standing hip-to-ankle span as a reference." },
    ],
    recommendedChecks: [{ protocol: "squat-side", rationale: "A profile shows the hip, knee, and ankle together as the body lowers." }],
    generalMovementCues: ["Keep the ankle and foot in view when comparing frames.", "Compare knee bend and hip drop at the bottom of each rep."],
    seekCareGuidance: ["Get urgent medical advice for sudden swelling in one calf, especially with pain or warmth.", "Seek emergency care if calf pain or swelling comes with shortness of breath or chest pain.", "Get urgent medical advice if sudden pain at the back of the ankle makes walking difficult."],
  },
  {
    id: "upper-back-scapula", name: "Upper back and shoulder blades", anatomicalLabel: "Upper thoracic and scapular region", view: "back", bodyGroup: "trunk",
    relatedMovements: ["arm_raise"],
    overview: "The shoulder blades move on the rib cage as the arms lift overhead. Video checks use upper-arm and trunk landmarks to describe the reach.",
    movementPatternsToReview: [
      { protocol: "raise-front", metric: "peakDifference", text: "Compare the two upper arms’ highest projected angles in degrees." },
      { protocol: "raise-side", metric: "trunkChange", text: "Check whether the shoulder-to-hip line leans forward or backward relative to the arms-down position." },
    ],
    recommendedChecks: [
      { protocol: "raise-front", rationale: "A head-on recording shows both upper arms so you can compare projected peak height." },
      { protocol: "raise-side", rationale: "A profile shows changes in the shoulder-to-hip line as the arm rises." },
    ],
    generalMovementCues: ["Compare arm peaks across reps from the same camera angle.", "Notice when the trunk angle changes relative to the reach."],
    seekCareGuidance: ["See a clinician if pain between the shoulder blades persists or worsens at night.", "Seek emergency care if back pain follows a serious accident or occurs with chest pain."],
  },
  {
    id: "posterior-shoulder", name: "Back of shoulder", anatomicalLabel: "Posterior shoulder", view: "back", bodyGroup: "upper_body",
    relatedMovements: ["arm_raise"],
    overview: "The back of the shoulder lies where the upper arm meets the shoulder blade. As the arm rises, the shoulder-to-elbow line changes angle in the video.",
    movementPatternsToReview: [
      { protocol: "raise-front", metric: "peakTimingOffset", text: "Compare the time each arm reaches its highest angle, in milliseconds." },
      { protocol: "raise-side", metric: "armElevation", text: "Compare the measured arm’s peak angle across complete raises." },
    ],
    recommendedChecks: [
      { protocol: "raise-front", rationale: "Both arms are visible in the same recording for comparing when they reach their peaks." },
      { protocol: "raise-side", rationale: "A profile keeps the measured shoulder and elbow visible through the forward reach." },
    ],
    generalMovementCues: ["Watch when the upper arm reaches its highest point before lowering.", "Compare the reach on successive reps filmed from the same angle."],
    seekCareGuidance: ["Get urgent medical advice if severe pain or swelling starts after a fall or impact, or you cannot move the arm.", "Get urgent medical advice for persistent pins and needles or loss of feeling in the arm."],
  },
] as const satisfies readonly RegionContent[];

export type RegionId = (typeof regions)[number]["id"];
export type AnatomyRegion = RegionContent & { readonly id: RegionId };
export const anatomyRegions: readonly AnatomyRegion[] = regions;
