/** Downloads Axivley's timestamped pose export through a browser-local object URL. */

import { buildPoseExport, poseExportFilename } from "./exportPose";

/**
 * Serialize the extraction and quality summary as JSON and release the temporary URL after the
 * download starts.
 */
export function downloadPose(...args: Parameters<typeof buildPoseExport>) {
  const payload = buildPoseExport(...args);
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  try {
    link.href = url;
    link.download = poseExportFilename(payload.clip.fileName);
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to open the blob before disposing of its URL.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
