import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";

export function reviewExtraction(result: PoseExtractionResult) {
  const quality = evaluatePoseQuality(result);
  const analysis = analyzePoseExtraction(result, quality);
  const assessment = assessMovementAnalysis(analysis, quality);
  return { result, quality, analysis, assessment };
}
