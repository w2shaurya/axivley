/** Builds Axivley's standalone browser interface for manual video labels and landmark references. */

/**
 * Manage reference marks and digitization in the browser. Keep the function self-contained because
 * the page embeds its source.
 */
function runLabeler() {
  const $ = id => document.getElementById(id);
  const video = $("video");
  const canvas = $("canvas");
  const context = canvas.getContext("2d");
  let status, clip, rows, marks, partials, digitized, phase, joint, presented, reveal, callback;
  let referenceUndo = [], digitizeUndo = [];
  let refDirty = false, digitizeDirty = false;
  let refEdits = 0, digitizeEdits = 0;

  function touchReferences() { refDirty = true; refEdits += 1; }
  function touchDigitization() { digitizeDirty = true; digitizeEdits += 1; }

  function message(text) { $("message").textContent = text; }
  async function api(path, data) {
    const response = await fetch(path, data === undefined ? undefined : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }
  function options(element, values, text = value => value.replaceAll("_", " ")) {
    element.replaceChildren(...values.map(value => new Option(text(value), value)));
  }
  function renderPicker() {
    options($("clip"), status.clips.map(item => item.clipId), id => {
      const item = status.clips.find(entry => entry.clipId === id);
      return `${id} · ${item.state}`;
    });
    $("clip").value = clip.clipId;
  }
  function renderMarks() {
    $("marks").textContent = marks.startMs === undefined ? "Ready for a start mark." :
      `Start ${marks.startMs} ms${marks.peakOrBottomMs === undefined ? "" : `, turn ${marks.peakOrBottomMs} ms`}`;
    $("reps").replaceChildren(...rows.map(({ startMs, peakOrBottomMs, endMs }) => {
      const row = document.createElement("tr");
      for (const value of [startMs, peakOrBottomMs, endMs]) {
        const cell = row.insertCell();
        cell.textContent = value;
      }
      return row;
    }));
    $("partials").textContent = partials.length ? `Partial marks (ms) ${partials.join(", ")}` : "No partial marks.";
  }
  function loadClip(id) {
    video.pause();
    clip = status.clips.find(item => item.clipId === id);
    rows = structuredClone(clip.reps ?? []);
    partials = [...clip.partials];
    marks = {};
    referenceUndo = [];
    digitizeUndo = [];
    refDirty = false;
    digitizeDirty = false;
    presented = null;
    reveal = null;
    $("meta").textContent = `${clip.clipId} · ${clip.movement} · ${clip.split}`;
    $("actual").value = clip.actualView ?? "";
    $("protocol").hidden = true;
    $("reveal").hidden = false;
    $("condition").textContent = "";
    $("count").value = clip.completeRepCount ?? "";
    $("timed").checked = clip.reps !== null;
    $("notes").value = clip.notes;
    $("reviewed").checked = clip.state === "annotated";
    $("clock").textContent = "Waiting for a video frame";
    $("clock").removeAttribute("data-ms");
    digitized = structuredClone(status.digitization?.clips.find(item => item.clipId === id) ?? null);
    $("digitize").hidden = !digitized;
    phase = "neutral";
    if (digitized) {
      options($("phase"), digitized.frames.map(frame => frame.label));
      options($("joint"), status.digitization.names[clip.movement]);
      joint = $("joint").value;
      $("near-side").value = digitized.measuredSide ?? "";
      $("facing").value = digitized.facingDirection ?? "";
      renderDigitization();
    }
    video.src = "/api/video/" + clip.clipId;
    renderPicker();
    renderMarks();
    message("");
  }
  function watchVideo() {
    if (!video.requestVideoFrameCallback) {
      message("Use a browser that exposes decoded video frame timestamps.");
      return;
    }
    if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    const onFrame = (_, metadata) => {
      presented = Math.round(metadata.mediaTime * 1000);
      $("clock").textContent = `${presented} ms`;
      $("clock").dataset.ms = String(presented);
      paint();
      callback = video.requestVideoFrameCallback(onFrame);
    };
    callback = video.requestVideoFrameCallback(onFrame);
  }
  function seek(time) {
    if (!Number.isFinite(video.duration)) return;
    video.pause();
    const target = Math.max(0, Math.min(time, Math.max(0, video.duration - 0.001)));
    if (Math.abs(video.currentTime - target) < 0.00001) return;
    video.currentTime = target;
  }
  function step(frames) {
    const start = presented === null ? video.currentTime : presented / 1000;
    seek(start + frames / (clip.nominalFps ?? 30) + 0.001);
  }
  function frameTime() {
    if (presented === null || video.seeking) throw new Error("Wait for the decoded frame before marking.");
    video.pause();
    return presented;
  }
  function referenceMark(key) {
    if (key === "u" || key === "backspace") {
      const previous = referenceUndo.pop();
      if (previous) {
        ({ marks, rows, partials } = previous);
        touchReferences();
        renderMarks();
      }
      return;
    }
    const time = frameTime();
    const previous = structuredClone({ marks, rows, partials });
    if (key === "s") {
      if (marks.startMs !== undefined) throw new Error("Finish, mark partial, or undo the current rep first.");
      if (time < (rows.at(-1)?.endMs ?? 0)) throw new Error("Start must follow the last completed row.");
      marks = { startMs: time };
    } else if (key === "b") {
      if (marks.startMs === undefined || time < marks.startMs) throw new Error("Mark the rep start before its turn.");
      marks.peakOrBottomMs = time;
    } else if (key === "e") {
      if (marks.peakOrBottomMs === undefined || time < marks.peakOrBottomMs || time <= marks.startMs) {
        throw new Error("Mark the start and turn before the end.");
      }
      rows.push({ ...marks, endMs: time });
      marks = {};
    } else if (key === "p") {
      partials.push(time);
      marks = {};
    }
    referenceUndo.push(previous);
    touchReferences();
    renderMarks();
    message("");
  }
  async function revealProtocol() {
    const id = clip.clipId;
    const details = await api("/api/protocol/" + id);
    if (id !== clip.clipId) return;
    reveal = details;
    $("condition").textContent = `${details.requestedProtocol} · ${details.condition ?? "Condition unrecorded"}`;
    $("expected").value = ($("actual").value || null) === clip.actualView ? details.expectedViewStatus ?? "" : "";
    $("quality").value = details.referenceQualityClass ?? "";
    $("protocol").hidden = false;
    $("reveal").hidden = true;
  }
  async function saveReferences() {
    if ($("timed").checked && marks.startMs !== undefined) throw new Error("Finish or undo the open rep before saving timing.");
    if ($("count").value !== "" && !$("count").validity.valid) throw new Error("Enter a whole, nonnegative count.");
    const actualView = $("actual").value || null;
    const expectedViewStatus = $("expected").value || null;
    const referenceQualityClass = $("quality").value || null;
    const edit = refEdits;
    const result = await api("/api/annotations", { revision: status.revision, clipId: clip.clipId,
      completeRepCount: $("count").value === "" ? null : $("count").valueAsNumber,
      reps: $("timed").checked ? rows : null, actualView, partials,
      notes: $("notes").value, reviewed: $("reviewed").checked,
      ...(reveal && (actualView !== clip.actualView || expectedViewStatus !== reveal.expectedViewStatus) ? { expectedViewStatus } : {}),
      ...(reveal && referenceQualityClass !== reveal.referenceQualityClass ? { referenceQualityClass } : {}),
    });
    status.revision = result.revision;
    status.clips[status.clips.findIndex(item => item.clipId === result.clip.clipId)] = result.clip;
    if (clip.clipId === result.clip.clipId) {
      clip = result.clip;
      if (reveal) reveal = { ...reveal, expectedViewStatus, referenceQualityClass };
      refDirty = refEdits !== edit;
      renderPicker();
      message("Clip labels saved.");
    }
  }

  function currentFrame() { return digitized?.frames.find(frame => frame.label === phase); }
  function paint() {
    if (!digitized || video.readyState < 2) return;
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const frame = currentFrame();
    if (frame.status !== "captured" || presented !== frame.timestampMs) return;
    for (const [name, point] of Object.entries(frame.landmarks)) {
      if (point.status !== "clicked") continue;
      context.beginPath();
      context.arc(point.xPx, point.yPx, Math.max(3, canvas.width / 180), 0, Math.PI * 2);
      context.fillStyle = name === joint ? "#ffe585" : "#76ebd0";
      context.fill();
      context.strokeStyle = "#142329";
      context.stroke();
    }
  }
  function renderDigitization() {
    const frame = currentFrame();
    const names = status.digitization.names[clip.movement];
    const points = frame.status === "captured" ? frame.landmarks : {};
    options($("joint"), names, name => `${name.replaceAll("_", " ")}${points[name] ? ` · ${points[name].status}` : ""}`);
    $("joint").value = joint;
    options($("phase"), digitized.frames.map(item => item.label), label => {
      const item = digitized.frames.find(entry => entry.label === label);
      return `${label} · ${item.status}`;
    });
    $("phase").value = phase;
    $("frame-state").textContent = frame.status === "captured"
      ? `${frame.timestampMs} ms · ${Object.keys(points).length}/${names.length} landmarks recorded`
      : frame.status === "unavailable" ? `Unavailable · ${frame.reason.replaceAll("_", " ")}` : "Frame pending";
    paint();
  }
  function setFrame(frame) {
    digitizeUndo.push(structuredClone(digitized));
    digitized.frames[digitized.frames.findIndex(item => item.label === phase)] = frame;
    touchDigitization();
    renderDigitization();
  }
  function capture() {
    const timestampMs = frameTime();
    if (currentFrame().status === "captured" && currentFrame().timestampMs === timestampMs) return;
    if (currentFrame().status === "captured" && Object.keys(currentFrame().landmarks).length &&
        !window.confirm("Replace this keyframe and its landmarks?")) return;
    setFrame({ label: phase, status: "captured", timestampMs, widthPx: video.videoWidth, heightPx: video.videoHeight, landmarks: {} });
    message("Keyframe captured. Select a landmark and click its position.");
  }
  function landmarkChange(point) {
    const frame = currentFrame();
    if (frame.status !== "captured") throw new Error("Capture a keyframe first.");
    setFrame({ ...frame, landmarks: { ...frame.landmarks, [joint]: point } });
  }
  function clickCanvas(event) {
    const frame = currentFrame();
    if (frame.status !== "captured" || !video.paused || video.seeking || frame.timestampMs !== presented ||
      frame.widthPx !== video.videoWidth || frame.heightPx !== video.videoHeight) {
      throw new Error("Capture or return to the saved keyframe and pause before clicking.");
    }
    const bounds = canvas.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    const y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height));
    landmarkChange({ status: "clicked", x, y, xPx: x * frame.widthPx, yPx: y * frame.heightPx });
  }
  function jumpToFrame() {
    const frame = currentFrame();
    if (frame.status === "captured") seek(frame.timestampMs / 1000 + 0.001);
  }
  async function saveDigitization() {
    const edit = digitizeEdits;
    const saved = { ...digitized, actualView: clip.actualView ?? "unknown", measuredSide: $("near-side").value || null,
      facingDirection: $("facing").value || null };
    const result = await api("/api/digitization", { revision: status.digitization.revision, clip: saved });
    status.digitization.revision = result.revision;
    const index = status.digitization.clips.findIndex(item => item.clipId === saved.clipId);
    status.digitization.clips[index] = saved;
    if (clip.clipId === saved.clipId) {
      digitizeDirty = digitizeEdits !== edit;
      if (!digitizeDirty) digitized = structuredClone(saved);
      message("Digitization saved.");
    }
  }

  function action(handler) {
    return async event => {
      try { await handler(event); } catch (error) { message(error.message); }
    };
  }
  function saveButton(id, handler) {
    $(id).onclick = action(async () => {
      $(id).disabled = true;
      try { await handler(); } finally { $(id).disabled = false; }
    });
  }
  $("clip").onchange = () => {
    if ((refDirty || digitizeDirty) && !window.confirm("Leave this clip and discard its unsaved changes?")) {
      $("clip").value = clip.clipId;
      return;
    }
    loadClip($("clip").value);
  };
  window.addEventListener("beforeunload", event => {
    if (refDirty || digitizeDirty) event.preventDefault();
  });
  $("reference").addEventListener("input", touchReferences);
  $("actual").onchange = () => {
    $("expected").value = "";
    if (reveal) message("Confirm the expected view status for the new view, or leave it blank.");
  };
  for (const id of ["near-side", "facing"]) $(id).oninput = touchDigitization;
  $("reveal").onclick = action(revealProtocol);
  saveButton("save-references", saveReferences);
  saveButton("save-digitization", saveDigitization);
  $("phase").onchange = () => {
    phase = $("phase").value;
    renderDigitization();
    jumpToFrame();
  };
  $("joint").onchange = () => { joint = $("joint").value; paint(); };
  $("zoom").oninput = () => { canvas.style.width = `${$("zoom").value}%`; };
  $("capture").onclick = action(capture);
  $("jump").onclick = jumpToFrame;
  $("skip-frame").onclick = action(() => {
    if (currentFrame().status === "captured" && !window.confirm("Mark this keyframe unavailable and discard its landmarks?")) return;
    setFrame({ label: phase, status: "unavailable", reason: $("reason").value });
  });
  $("skip-point").onclick = action(() => landmarkChange({ status: "unavailable", reason: $("reason").value }));
  $("undo-point").onclick = () => {
    const previous = digitizeUndo.pop();
    if (previous) {
      digitized = previous;
      $("near-side").value = previous.measuredSide ?? "";
      $("facing").value = previous.facingDirection ?? "";
      touchDigitization();
      renderDigitization();
    }
  };
  canvas.onclick = action(clickCanvas);
  document.querySelectorAll("[data-mark]").forEach(button => {
    button.onclick = action(() => referenceMark(button.dataset.mark));
  });
  video.addEventListener("loadstart", watchVideo);
  video.addEventListener("error", () => message("This video could not be opened. Check the raw file or try a frame-preserving MP4."));
  document.addEventListener("keydown", action(async event => {
    const key = event.key.toLowerCase();
    if (!clip || event.target.matches?.("input, textarea, select, [contenteditable]") || event.ctrlKey || event.altKey || event.metaKey ||
      (key === " " && event.target.matches?.("button"))) return;
    if (![" ", "arrowleft", "arrowright", "s", "b", "e", "p", "u", "backspace"].includes(key)) return;
    event.preventDefault();
    if (key === " ") {
      if (video.paused) await video.play();
      else video.pause();
    } else if (key.startsWith("arrow")) {
      step((key === "arrowleft" ? -1 : 1) * (event.shiftKey ? 5 : 1));
    } else if (!event.repeat) referenceMark(key);
  }));

  api("/api/status").then(data => {
    status = data;
    if (data.digitization) options($("reason"), data.digitization.reasons);
    loadClip(data.clips[0].clipId);
  }).catch(error => message(error.message));
}

/** Render the standalone HTML with the server's nonce for inline styles and script. */
export function labelerPage(nonce) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Axivley blind labeler</title><style nonce="${nonce}">
:root{color-scheme:dark;font:16px/1.45 system-ui;background:#142329;color:#eaf2ef}body{margin:auto;max-width:76rem;padding:1.25rem}
h1,h2{line-height:1.2;margin-top:0}h1{font-size:1.8rem}h2{font-size:1.15rem}fieldset{margin:1rem 0;border:1px solid #557273}
label{display:inline-flex;gap:.45rem;align-items:center;margin:.35rem .65rem .35rem 0}button,input,textarea,select{font:inherit}
button,select,input:not([type=checkbox],[type=range]),textarea{padding:.35rem .55rem;border:1px solid #6f9290;border-radius:.3rem}
button{cursor:pointer;background:#254744;color:inherit}button:disabled{opacity:.55}video{display:block;width:100%;max-height:60vh;background:#071416}
:focus-visible{outline:2px solid #ffe585;outline-offset:2px}#workspace{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:1.25rem}
#clock{font-variant-numeric:tabular-nums;color:#aee4d8}#message{min-height:1.5em;color:#ffe585}textarea{width:100%;box-sizing:border-box}
th,td{text-align:right;padding:.15rem .65rem}.keys{font-size:.9rem}#canvas-wrap{max-height:65vh;overflow:auto;background:#071416}
canvas{display:block;width:100%;height:auto;cursor:crosshair}#digitize{margin-top:1.25rem}p{margin:.55rem 0}
@media(max-width:790px){#workspace{grid-template-columns:1fr}}
</style></head><body>
<h1>Axivley blind labeler</h1>
<label>Clip <select id="clip"></select></label><span id="meta"></span>
<p id="message" role="status" aria-live="polite"></p>
<div id="workspace"><section aria-label="Raw video"><video id="video" controls playsinline preload="auto"></video>
<p id="clock">Waiting for a video frame</p>
<p class="keys">Space plays or pauses. ← and → step one frame. Hold Shift to step five.</p></section>
<section id="reference" aria-labelledby="reference-heading"><h2 id="reference-heading">Clip labels</h2>
<label>Actual view <select id="actual"><option value="">Unknown</option><option>front</option><option>side</option><option>oblique</option><option>back</option></select></label>
<div><button id="reveal">Reveal requested protocol</button></div>
<div id="protocol" hidden><p id="condition"></p>
<label>Expected view status <select id="expected"><option value="">Unknown</option><option>matched</option><option>adapted</option><option>conflict</option><option>uncertain</option></select></label>
<label>Tracking quality <select id="quality"><option value="">Unknown</option><option>usable</option><option>caution</option><option>unusable</option></select></label></div>
<fieldset><legend>Event timing</legend>
<button data-mark="s">Start (S)</button> <button data-mark="b">Bottom or peak (B)</button> <button data-mark="e">End (E)</button>
<button data-mark="p">Partial (P)</button> <button data-mark="u">Undo (U or Backspace)</button>
<p id="marks"></p><table aria-label="Complete rep marks in milliseconds"><thead><tr><th>Start (ms)</th><th>Turn (ms)</th><th>End (ms)</th></tr></thead><tbody id="reps"></tbody></table><p id="partials"></p>
<label><input id="timed" type="checkbox"> Timing covers all complete reps</label></fieldset>
<label>True complete count <input id="count" type="number" min="0" step="1" placeholder="Unknown"></label>
<p><label for="notes">Private rater notes</label><textarea id="notes" maxlength="8000" rows="3"></textarea></p>
<label><input id="reviewed" type="checkbox"> Mark clip annotated</label>
<button id="save-references">Save clip labels</button>
</section></div>
<section id="digitize" hidden aria-labelledby="digitize-heading"><h2 id="digitize-heading">Manual digitization</h2>
<p>Use the last neutral frame before the first complete rep, its turning frame, and its first return frame.</p>
<label>Keyframe <select id="phase"></select></label><button id="capture">Capture current frame</button> <button id="jump">Go to saved frame</button>
<p id="frame-state"></p>
<label>Landmark <select id="joint"></select></label><button id="undo-point">Undo digitization edit</button>
<label>Reason <select id="reason"></select></label><button id="skip-point">Mark landmark unavailable</button>
<button id="skip-frame">Mark frame unavailable</button>
<p><label>Near side <select id="near-side"><option value="">Unknown or front</option><option>left</option><option>right</option></select></label>
<label>Facing screen <select id="facing"><option value="">Unknown or front</option><option>left</option><option>right</option></select></label>
<label>Zoom <input id="zoom" type="range" min="100" max="300" step="25" value="100"></label>
<button id="save-digitization">Save digitization</button></p>
<div id="canvas-wrap"><canvas id="canvas" aria-label="Video frame for landmark clicks"></canvas></div>
</section><script nonce="${nonce}">(${runLabeler.toString()})();</script></body></html>`;
}
