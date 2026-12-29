/** Maps Axivley's normalized pose landmarks onto the video replay canvas. */

import { lowVisibility } from "@/lib/pose/quality";
import { isInFrame } from "@/lib/pose/image-support";
import type { PoseFrame } from "@/lib/pose/types";

export const poseConnections = [
  [7, 3], [3, 2], [2, 1], [1, 0], [0, 4], [4, 5], [5, 6], [6, 8], [9, 10],
  [11, 12], [11, 13], [13, 15], [15, 17], [15, 19], [15, 21], [17, 19],
  [12, 14], [14, 16], [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
] as const;

/**
 * Fit the video inside the display box without stretching. Return the centered content rectangle
 * in CSS pixels.
 */
export function containVideoRect(width: number, height: number, videoWidth: number, videoHeight: number) {
  const scale = Math.min(width / videoWidth, height / videoHeight);
  const contentWidth = videoWidth * scale;
  const contentHeight = videoHeight * scale;
  return {
    x: (width - contentWidth) / 2, y: (height - contentHeight) / 2,
    width: contentWidth, height: contentHeight,
  };
}

/**
 * Size the canvas for device pixel density and draw within the video bounds. Clear missing frames
 * and mark hip and ankle midpoints only at the supplied evidence time.
 */
export function createPoseOverlay(canvas: HTMLCanvasElement, video: HTMLVideoElement, evidenceMs?: number) {
  const context = canvas.getContext("2d");
  const tokens = getComputedStyle(canvas);
  const white = tokens.getPropertyValue("--kinema-overlay").trim();
  const teal = tokens.getPropertyValue("--kinema-accent").trim();
  const ochre = tokens.getPropertyValue("--kinema-caution").trim();
  let width = 0;
  let height = 0;
  let scale = 1;

  return {
    resize() {
      const rect = video.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      scale = window.devicePixelRatio || 1;
      const pixelWidth = Math.round(width * scale);
      const pixelHeight = Math.round(height * scale);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    },
    draw(frame?: PoseFrame) {
      if (!context) return;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.clearRect(0, 0, width, height);
      if (!frame?.detected || !video.videoWidth || !video.videoHeight) return;

      const rect = containVideoRect(width, height, video.videoWidth, video.videoHeight);
      const landmarks = frame.landmarks.map(point => isInFrame(point) ? {
        x: rect.x + point.x * rect.width,
        y: rect.y + point.y * rect.height,
        low: point.visibility < lowVisibility,
      } : null);
      context.save();
      context.beginPath();
      context.rect(rect.x, rect.y, rect.width, rect.height);
      context.clip();
      context.lineWidth = 2;
      context.lineCap = "round";
      for (const [from, to] of poseConnections) {
        const a = landmarks[from];
        const b = landmarks[to];
        if (!a || !b) continue;
        context.strokeStyle = a.low || b.low ? ochre : white;
        context.beginPath();
        context.moveTo(a.x, a.y);
        context.lineTo(b.x, b.y);
        context.stroke();
      }
      for (const point of landmarks) {
        if (!point) continue;
        const { x, y, low } = point;
        context.fillStyle = low ? ochre : teal;
        context.beginPath();
        context.arc(x, y, 3, 0, 2 * Math.PI);
        context.fill();
      }
      if (frame.timestampMs === evidenceMs) {
        const [leftHip, rightHip, leftAnkle, rightAnkle] = [23, 24, 27, 28].map(index => landmarks[index]);
        if (leftHip && rightHip && leftAnkle && rightAnkle) {
          const hipX = (leftHip.x + rightHip.x) / 2;
          const hipY = (leftHip.y + rightHip.y) / 2;
          const ankleX = (leftAnkle.x + rightAnkle.x) / 2;
          const ankleY = (leftAnkle.y + rightAnkle.y) / 2;
          context.strokeStyle = ochre;
          context.lineWidth = 3;
          context.setLineDash([6, 4]);
          context.beginPath();
          context.moveTo(ankleX, ankleY);
          context.lineTo(ankleX, hipY);
          context.stroke();
          context.setLineDash([]);
          context.beginPath();
          context.moveTo(ankleX, hipY);
          context.lineTo(hipX, hipY);
          context.stroke();
          context.fillStyle = ochre;
          for (const [x, y] of [[hipX, hipY], [ankleX, ankleY]]) {
            context.beginPath();
            context.arc(x, y, 5, 0, 2 * Math.PI);
            context.fill();
          }
        }
      }
      context.restore();
    },
  };
}
