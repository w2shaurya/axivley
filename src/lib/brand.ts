/** Centralizes Axivley's product copy, report titles and public research and documentation links. */

const repositoryUrl = "https://github.com/w2shaurya/axivley";
const docsUrl = `${repositoryUrl}/blob/main/docs`;

export const brand = {
  name: "Axivley",
  formerName: "Kinema",
  repositoryUrl,
  docs: {
    methodology: `${docsUrl}/METHODOLOGY.md`,
    assessmentRules: `${docsUrl}/ASSESSMENT_RULES.md`,
    validation: `${docsUrl}/VALIDATION.md`,
    batch2Results: `${docsUrl}/evaluation/BATCH_2_RESULTS.md`,
    benchmarkProtocol: `${docsUrl}/BENCHMARK_PROTOCOL.md`,
  },
  researchUrl: "https://github.com/w2shaurya/biomechanical-pose-estimation",
  tagline: "Understand your movement.",
  description: "Review squats and overhead arm raises from a video in your browser.",
  reportTitleMovement: "Axivley movement report",
  reportTitleSymptom: "Axivley symptom summary",
  scope: "Axivley provides educational 2D movement feedback. This feedback is not a medical diagnosis.",
} as const;
