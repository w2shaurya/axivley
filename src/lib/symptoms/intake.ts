/** Manages Axivley's in-memory regional symptom questions and printable answers. */

import type { AnatomyRegion, RegionId } from "@/lib/anatomy/regions";

const choices = (labels: readonly string[]) => labels.map(label => ({ value: label, label }));
type Option = ReturnType<typeof choices>[number];
type CoreField = "location" | "side" | "intensity" | "sensation" | "onset" | "duration" | "frequency" | "triggers" | "relief" | "note";
type CheckField = `check-${number}`;
type Field = CoreField | CheckField;
type Answers = Partial<Record<Field, string | string[]>>;
type Prompt = { id: Field; title: string; label: string } & (
  | { kind: "choice" | "multiple"; options: Option[] }
  | { kind: "note" }
  | { kind: "check"; guidance: string }
);

type Draft = { region: AnatomyRegion; answers: Answers };
export type Intake = { status: "idle" } | (Draft & (
  | { status: "questions"; field: Field }
  | { status: "review" }
));
type Action =
  | { type: "start"; region: AnatomyRegion }
  | { type: "answer"; value: string | string[] }
  | { type: "next" | "skip" | "back" | "stop" | "clear" | "edit" };

export const symptomNoteLimit = 160;
export const selfReportScope = "This handout records what you reported. It does not provide a medical diagnosis.";

// The question order within each region matches its reviewed guidance.
const checks = {
  "anterior-knee": [
    "Has your knee locked, given way, or swollen a lot, or have you been unable to put weight on it?",
    "Is your knee hot or red while you feel feverish or unwell?",
  ],
  "lateral-hip": [
    "Does your hip pain keep coming back, interrupt sleep, or limit daily activity?",
    "Did severe hip pain start suddenly, or is the hip hot and swollen?",
  ],
  "anterior-hip": [
    "Does the pain keep coming back or interfere with sleep or walking?",
    "Did severe hip pain start after a fall or impact?",
  ],
  "anterior-ankle-shin": [
    "After a fall or twist, did you have severe ankle pain, a change in shape, or trouble walking because you could not put weight on it?",
    "Have tingling or reduced feeling in your foot persisted?",
  ],
  "anterior-shoulder": [
    "Did severe shoulder pain start suddenly, are you unable to lift your arm, or did your shoulder change shape after a fall?",
    "Have pins and needles or loss of feeling in your arm persisted?",
  ],
  "upper-neck-trapezius": [
    "Have you had persistent tingling or a cold feeling in your arm along with neck symptoms?",
    "With neck pain, have you developed new difficulty walking or using your hands?",
  ],
  lumbar: [
    "With back pain, have you had new numbness around your genitals or anus, sudden trouble passing urine, or sudden loss of bladder or bowel control?",
    "Did your back pain start after a serious accident?",
    "Does your back pain keep worsening or get worse at night?",
  ],
  "posterior-hip": [
    "Does your hip pain keep coming back, affect sleep, or make daily movement difficult?",
    "After a fall, did you have severe hip pain or were you unable to put weight on your leg?",
  ],
  "posterior-thigh": [
    "Did sudden pain at the back of your thigh make standing or walking difficult?",
    "Is bruising or swelling extensive or getting worse?",
  ],
  "calf-achilles": [
    "Did one calf swell suddenly?",
    "Do you have calf pain or swelling along with chest pain or shortness of breath?",
    "Did sudden pain at the back of your ankle make walking difficult?",
  ],
  "upper-back-scapula": [
    "Does pain between your shoulder blades persist or get worse at night?",
    "Did your back pain start after a serious accident, or do you also have chest pain?",
  ],
  "posterior-shoulder": [
    "Did severe shoulder pain or swelling start after a fall or impact, or are you unable to move your arm?",
    "Have pins and needles or loss of feeling in your arm persisted?",
  ],
} satisfies Record<RegionId, string[]>;

const acuteChecks: Partial<Record<RegionId, number>> = {
  "lateral-hip": 1, "anterior-hip": 1, "posterior-hip": 1, "upper-neck-trapezius": 1,
  lumbar: 1, "calf-achilles": 1, "upper-back-scapula": 1,
};

function choice(id: CoreField, label: string, title: string, labels: string[], kind: "choice" | "multiple" = "choice"): Prompt {
  return { id, label, title, kind, options: choices(labels) };
}

const detailPrompts = [
  choice("intensity", "Intensity", "How strong is the sensation?", Array.from({ length: 11 }, (_, score) =>
    score === 0 ? "0 · None" : score === 10 ? "10 · Strongest you can imagine" : String(score))),
  choice("sensation", "Sensation", "What does it feel like?", [
    "Stiff or tight", "Aching", "Sharp or pinching", "Burning or tingling", "Unstable or gives way", "Other",
  ], "multiple"),
  choice("onset", "Onset", "How did it start?", ["Gradually", "Suddenly", "Unsure"]),
];
const contextPrompts = [
  choice("duration", "Duration", "How long ago did it start?", ["Today", "Less than a week ago", "1–4 weeks ago", "More than 4 weeks ago", "Unsure"]),
  choice("frequency", "Frequency", "How often do you notice it?", ["Once", "Occasionally", "Most days", "Constantly", "Unsure"]),
  choice("triggers", "Triggers", "When do you notice it more?", [
    "During exercise", "After exercise", "During daily activities", "While resting", "At night", "No clear trigger", "Other",
  ], "multiple"),
  choice("relief", "Relieving factors", "What seems to ease it?", [
    "Rest", "Changing position", "Gentle movement", "Nothing I’ve noticed", "Other",
  ], "multiple"),
  { id: "note", label: "Note", title: "Anything else you want to remember?", kind: "note" } satisfies Prompt,
];

function safetyPrompts({ region, answers }: Draft): Prompt[] {
  const prompts = checks[region.id].map((title, index): Prompt => ({
    id: `check-${index}`, kind: "check", title, label: title, guidance: region.seekCareGuidance[index],
  }));
  const acute = acuteChecks[region.id];
  if (answers.onset === "Suddenly" && acute !== undefined) prompts.unshift(...prompts.splice(acute, 1));
  return prompts;
}

function prompts(draft: Draft): Prompt[] {
  const { region, answers } = draft;
  const sides = region.bodyGroup === "trunk" || region.id === "upper-neck-trapezius"
    ? ["Left", "Right", "Both", "Midline"] : ["Left", "Right", "Both"];
  return [
    choice("location", "Location", "Where do you feel it?", [region.name]),
    ...(answers.location ? [choice("side", "Side", "Which side?", sides)] : []),
    ...detailPrompts, ...(answers.location ? safetyPrompts(draft) : []), ...contextPrompts,
  ];
}

/** Resolve the active question from the current answers, falling back to the first context prompt. */
export function currentPrompt(state: Extract<Intake, { status: "questions" }>): Prompt {
  return prompts(state).find(prompt => prompt.id === state.field) ?? contextPrompts[0];
}

function nextField(draft: Draft, field: Field, direction: 1 | -1): Intake {
  const steps = prompts(draft);
  const next = steps[steps.findIndex(step => step.id === field) + direction];
  return next ? { ...draft, status: "questions", field: next.id } : { ...draft, status: "review" };
}

/**
 * Clear the current response and remove dependent side and screening answers when location is
 * cleared.
 */
function withoutAnswer(state: Extract<Intake, { status: "questions" }>): Answers {
  const answers = { ...state.answers };
  delete answers[state.field];
  if (state.field === "location") {
    delete answers.side;
    for (const { id } of safetyPrompts(state)) delete answers[id];
  }
  return answers;
}

function setAnswer(state: Extract<Intake, { status: "questions" }>, value: string | string[]): Intake {
  const prompt = currentPrompt(state);
  const answers = withoutAnswer(state);
  if (prompt.kind === "note" && typeof value === "string") answers.note = value.slice(0, symptomNoteLimit);
  if (prompt.kind === "check" && typeof value === "string" && ["Yes", "No", "Unsure"].includes(value)) answers[prompt.id] = value;
  if (prompt.kind === "choice" && typeof value === "string" && prompt.options.some(option => option.value === value)) {
    answers[prompt.id] = value;
    if (prompt.id === "location") return { ...state, answers: { ...state.answers, location: value } };
  }
  if (prompt.kind === "multiple" && Array.isArray(value)) {
    const selected = prompt.options.filter(option => value.includes(option.value)).map(option => option.value);
    if (selected.length) answers[prompt.id] = selected;
  }
  return { ...state, answers };
}

/**
 * Apply navigation and answer changes to the active draft. Clearing discards the intake and
 * starting selects one region.
 */
export function updateIntake(state: Intake, action: Action): Intake {
  if (action.type === "clear") return { status: "idle" };
  if (action.type === "start") return { status: "questions", region: action.region, field: "location", answers: {} };
  if (state.status === "idle") return state;
  if (action.type === "edit") return { ...state, status: "questions", field: "location" };
  if (state.status !== "questions") return state;
  switch (action.type) {
    case "answer": return setAnswer(state, action.value);
    case "skip": return nextField({ ...state, answers: withoutAnswer(state) }, state.field, 1);
    case "next": return nextField(state, state.field, 1);
    case "back": return state.field === "location" ? state : nextField(state, state.field, -1);
    case "stop": return { ...state, status: "review" };
  }
}

/**
 * Format answered prompts for review or print, retaining zero intensity and including notes only
 * on request.
 */
export function intakeSummary(draft: Draft, note: "include" | "omit" = "omit") {
  const rows: { label: string; value: string }[] = [];
  for (const prompt of prompts(draft)) {
    if (prompt.kind === "check" || (prompt.kind === "note" && note === "omit")) continue;
    const value = draft.answers[prompt.id];
    if (!value?.length || (typeof value === "string" && !value.trim())) continue;
    const text = typeof value === "string" ? value : value.join(", ");
    rows.push({ label: prompt.label, value: prompt.id === "intensity" ? `${text.split(" · ")[0]} / 10` : text });
  }
  const flags = draft.answers.location ? safetyPrompts(draft).flatMap(prompt =>
    prompt.kind === "check" && draft.answers[prompt.id] === "Yes" ? [{ question: prompt.title, guidance: prompt.guidance }] : []) : [];
  return { rows, flags };
}
