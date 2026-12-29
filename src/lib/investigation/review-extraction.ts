/** Provides the shared Axivley review pipeline for browser sessions, examples and offline replay. */

import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";

/** Evaluate pose quality, analyze movement and apply assessment rules to the same extraction. */
export function reviewExtraction(result: PoseExtractionResult) {
  const quality = evaluatePoseQuality(result);
  const analysis = analyzePoseExtraction(result, quality);
  const assessment = assessMovementAnalysis(analysis, quality);
  return { result, quality, analysis, assessment };
}
