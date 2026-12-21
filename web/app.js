"use strict";

/* ============================================================
   MochiCut — vanilla single-page UI (no frameworks, no build step)
   Talks to the FastAPI server in src/mochicut/server.py.
   ============================================================ */

/* ------------------------------------------------------------ helpers ---- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\u0027/g, "&#39;");
}

function clamp(n, lo, hi) {
  const x = Number(n);
  if (!Number.isFinite(x)) return lo;
  return Math.min(hi, Math.max(lo, x));
}
function round(n, digits = 3) {
  const m = Math.pow(10, digits);
  return Math.round((Number(n) || 0) * m) / m;
}
function deepClone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }

function uid(prefix) {
  const bytes = new Uint8Array(5);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return prefix + "_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* Time as m:ss.s (tenths) or m:ss. */
function fmtTime(sec, tenths = true) {
  let t10 = Math.round(Math.max(0, Number(sec) || 0) * 10);
  const h = Math.floor(t10 / 36000); t10 -= h * 36000;
  const m = Math.floor(t10 / 600); t10 -= m * 600;
  const s = Math.floor(t10 / 10);
  const d = t10 % 10;
  let out = "";
  if (h > 0) out += h + ":" + String(m).padStart(2, "0") + ":";
  else out += m + ":";
  out += String(s).padStart(2, "0");
  if (tenths) out += "." + d;
  return out;
}

/* A friendly span: 12.4s for short things, m:ss.s for longer ones. */
function fmtSpan(sec) {
  const n = Math.max(0, Number(sec) || 0);
  return n < 60 ? n.toFixed(1) + "s" : fmtTime(n, true);
}

function fmtSpeed(value) {
  const n = Math.round((Number(value) || 1) * 100) / 100;
  return String(n) + "×";
}

function fmtBytes(bytes) {
  let n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  const text = i === 0 ? String(Math.round(n)) : n.toFixed(n >= 100 ? 0 : 1);
  return text + " " + units[i];
}

const ASPECT_LABELS = { original: "Original", vertical: "Vertical 9:16", landscape: "Landscape 16:9", square: "Square 1:1" };
const FIT_LABELS = { auto: "Auto", contain: "Fit", cover: "Fill" };
const FIT_HINTS = {
  auto: "Auto: smart framing for your chosen shape.",
  contain: "Fit: keep the whole picture — may add bars.",
  cover: "Fill: fill the frame — may crop the edges.",
};
const PRESET_LABELS = { none: "None", warm: "Warm", cool: "Cool", cinematic: "Cinematic", vivid: "Vivid", bright: "Bright", bw: "Black & white", faded: "Faded", custom: "Custom mix" };
const activityIconByKind = { info: "sparkles", media: "film", transcribe: "mic", skill: "book", plan: "sparkles", apply: "check", export: "download", error: "alert" };

function aspectLabel(value) { return ASPECT_LABELS[value] || "Original"; }
function presetLabel(id) {
  if (PRESET_LABELS[id]) return PRESET_LABELS[id];
  return String(id || "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try { return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return d.toLocaleString(); }
}
function relativeTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  if (diff < 45000) return "just now";
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return mins + " min ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  if (days < 7) return days + "d ago";
  try { return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); } catch (e) { return d.toLocaleDateString(); }
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

/* ------------------------------------------------------------- storage ---- */
const LS_PROMPTS = "mochicut.promptDrafts.v1";
const LS_DISMISSED = "mochicut.dismissedPlans.v1";
function readLocal(key, fallback) {
  try { const raw = window.localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw); } catch (e) { return fallback; }
}
function writeLocal(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode or file:// — drafts just stay in memory */ }
}

/* ---------------------------------------------------------- app state ---- */
const state = {
  meta: null,
  settings: null,
  projects: [],
  skills: null,
  skillsLoading: false,
  skillsError: null,
  project: null,
  projectId: null,
  clips: [],
  timelineRanges: [],
  duration: 0,
  selectedClipId: null,
  previewMediaId: null,
  playhead: 0,
  transcriptLines: null,
  transcriptMissing: [],
  transcriptLoading: false,
  transcriptError: null,
  transcriptFor: null,
  sidebarTab: "media",
  promptDraft: "",
  promptDrafts: {},
  dismissedPlans: {},
  promptDraftTimer: null,
  skillDraft: "",
  skillFormOpen: false,
  uploads: [],
  uploadSeq: 0,
  busy: null,
  busyTimer: null,
  save: { timer: null, dirty: false, saving: false, error: null, savedAt: null },
  clipsRev: 0,
  chain: Promise.resolve(),
  confirmResolve: null,
  projectModal: null,
  settingsDraft: null,
  settingsModels: { ollama: null, openai: null },
  settingsStatus: { ollama: null, openai: null },
  settingsBusy: null,
  lastFocusBeforeModal: null,
  popoverOpen: false,
  projectsFetchSeq: 0,
  previewPendingSeek: null,
  previewErrorShownFor: null,
  following: false,
  followIndex: -1,
  pendingAutoplay: false,
  clipAnimTimer: null,
  dragDepth: 0,
  exportRecord: null,
  settingsNotice: "",
};

const els = {};
const EL_IDS = [
  "boot", "boot-note", "boot-retry", "project-picker-btn", "project-popover", "popover-new-project", "project-list", "current-project-name",
  "save-status", "save-status-text", "settings-btn", "export-btn", "export-btn-icon", "export-btn-label",
  "welcome", "welcome-form", "welcome-name", "welcome-submit",
  "tab-media", "tab-skills", "tab-activity", "sidebar-body", "tab-count-media", "tab-count-skills",
  "preview-context", "transcribe-btn", "transcribe-icon", "transcribe-label", "preview-frame", "preview-video",
  "preview-empty", "preview-badge", "preview-loading", "preview-media-name", "preview-time",
  "prompt-input", "prompt-suggestions", "ask-btn", "ask-icon", "ask-btn-label", "ask-hint", "ask-model-note", "provider-badge",
  "plan-area", "output-res", "aspect-group", "fit-group", "fit-hint", "captions-enabled", "caption-style", "captions-hint",
  "clip-empty", "clip-form", "clip-index-note", "clip-summary-dot", "clip-summary-name", "clip-summary-meta",
  "clip-start", "clip-end", "clip-range-hint", "clip-speed-range", "clip-speed", "clip-speed-value", "clip-speed-hint",
  "clip-volume-range", "clip-volume-value", "clip-preset", "clip-grade-reset",
  "clip-brightness", "clip-brightness-value", "clip-contrast", "clip-contrast-value", "clip-saturation", "clip-saturation-value",
  "clip-transition", "clip-fade-head", "clip-transition-duration", "clip-transition-duration-value",
  "clip-split", "clip-move-left", "clip-move-right", "clip-duplicate", "clip-delete",
  "timeline-meta", "timeline-clock", "tl-split-btn", "timeline-canvas", "timeline-ruler", "timeline-track", "timeline-clips",
  "timeline-empty", "timeline-playhead", "playhead-bubble",
  "drop-overlay", "media-file-input",
  "settings-modal", "settings-form", "settings-panel-ollama", "settings-panel-openai",
  "ollama-host", "ollama-model", "ollama-test-btn", "ollama-test-status", "ollama-model-picker", "ollama-model-select",
  "openai-base-url", "openai-model", "openai-key", "openai-key-state", "openai-key-hint",
  "openai-test-btn", "openai-test-status", "openai-model-picker", "openai-model-select",
  "settings-save-btn", "settings-save-hint",
  "project-modal", "project-form", "project-name-input", "project-modal-title", "project-modal-sub", "project-submit-btn", "project-submit-label",
  "confirm-modal", "confirm-title", "confirm-message", "confirm-icon", "confirm-ok", "confirm-cancel",
  "export-modal", "export-video", "export-facts", "export-download-link", "export-history", "export-history-list",
  "toast-region",
];
function cacheEls() { for (const id of EL_IDS) els[id] = document.getElementById(id); }

function mediaById(id) { return ((state.project && state.project.media) || []).find((m) => m.id === id) || null; }
function selectedClip() { return state.clips.find((c) => c.id === state.selectedClipId) || null; }
function selectedClipIndex() { return state.clips.findIndex((c) => c.id === state.selectedClipId); }
function projectBase() { return "/api/projects/" + encodeURIComponent(state.projectId); }
function mediaFileUrl(projectId, mediaId) { return "/api/projects/" + encodeURIComponent(projectId) + "/media/" + encodeURIComponent(mediaId) + "/file"; }

/* ---------------------------------------------------------------- API ---- */
class ApiError extends Error {
  constructor(message, status = 0) { super(message); this.name = "ApiError"; this.status = status; }
}
class SaveFailedError extends Error {}

function detailToMessage(data, fallback) {
  if (data == null) return fallback || "";
  if (typeof data === "string") return data.trim().slice(0, 900) || fallback || "";
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail)) {
    return data.detail.map((item) => {
      if (item && typeof item === "object") {
        const loc = Array.isArray(item.loc) ? item.loc.filter((p) => p !== "body").join(".") : "";
        return (loc ? loc + ": " : "") + (item.msg || JSON.stringify(item));
      }
      return String(item);
    }).join("; ");
  }
  if (data.detail && typeof data.detail === "object") return data.detail.message || JSON.stringify(data.detail).slice(0, 900);
  if (typeof data.message === "string") return data.message;
  if (typeof data.error === "string") return data.error;
  return fallback || JSON.stringify(data).slice(0, 500);
}

async function api(path, options = {}) {
  const { method = "GET", body, signal } = options;
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err && err.name === "AbortError") throw err;
    throw new ApiError("Can’t reach MochiCut. Is the server still running on this PC?", 0);
  }
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
  if (!res.ok) {
    let msg = "";
    if (data && typeof data === "object") msg = detailToMessage(data, "");
    else if (typeof data === "string" && data.trim() && data.trim().length < 400 && data.trim().charAt(0) !== "<") msg = data.trim();
    if (!msg) msg = res.status >= 500 ? "MochiCut had a hiccup on the server. Check the terminal window for details." : "The server answered with an error (" + res.status + ").";
    throw new ApiError(msg, res.status);
  }
  return data;
}


/* -------------------------------------------------------------- toasts ---- */
const TOAST_ICONS = { success: "check", error: "alert", info: "sparkles" };
function showToast(opts = {}) {
  const region = els["toast-region"];
  if (!region) return;
  const type = opts.type === "error" || opts.type === "success" ? opts.type : "info";
  const { title = "", message = "", actionLabel = "", onAction = null } = opts;
  while (region.children.length >= 4) region.firstElementChild.remove();
  const el = make("div", "toast toast-" + type);
  el.setAttribute("role", type === "error" ? "alert" : "status");
  const icon = make("span", "toast-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-' + (TOAST_ICONS[type] || "sparkles") + '"></use></svg>';
  const body = make("div", "toast-body");
  const titleEl = make("p", "toast-title", title || (type === "error" ? "Something went wrong" : "Mochi says"));
  titleEl.textContent = titleEl.textContent;
  body.appendChild(titleEl);
  if (message) body.appendChild(make("p", "toast-message", String(message)));
  let dismissed = false;
  let timer = null;
  let remaining = opts.duration != null ? Number(opts.duration) : (type === "error" ? 9000 : (actionLabel ? 10000 : 4200));
  let startedAt = 0;
  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    if (timer) { clearTimeout(timer); timer = null; }
    el.classList.add("is-leaving");
    setTimeout(() => { if (el.isConnected) el.remove(); }, 200);
  }
  function arm() { if (remaining > 0) { startedAt = Date.now(); timer = setTimeout(dismiss, remaining); } }
  function hold() { if (timer) { clearTimeout(timer); timer = null; remaining -= (Date.now() - startedAt); } }
  el.addEventListener("mouseenter", hold);
  el.addEventListener("mouseleave", arm);
  el.addEventListener("focusin", hold);
  el.addEventListener("focusout", arm);
  if (actionLabel && typeof onAction === "function") {
    const actions = make("div", "toast-actions");
    const actionBtn = make("button", "toast-action", actionLabel);
    actionBtn.type = "button";
    actionBtn.addEventListener("click", () => { dismiss(); try { onAction(); } catch (err) { showErrorToast("That didn’t work", err); } });
    actions.appendChild(actionBtn);
    body.appendChild(actions);
  }
  const closeBtn = make("button", "icon-btn");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.innerHTML = '<svg class="icon icon-sm" aria-hidden="true"><use href="#i-x"></use></svg>';
  closeBtn.addEventListener("click", dismiss);
  el.appendChild(icon); el.appendChild(body); el.appendChild(closeBtn);
  region.appendChild(el);
  arm();
}
function showErrorToast(title, err) {
  const message = err && err.message ? err.message : (typeof err === "string" ? err : "Something unexpected happened.");
  showToast({ type: "error", title: title || "Something went wrong", message });
}

/* ---------------------------------------------------------- modals -------- */
const modalCleanups = {};
function openModal(id) {
  const modal = typeof id === "string" ? document.getElementById(id) : id;
  if (!modal) return;
  const anyOpen = document.querySelector(".modal-backdrop:not([hidden])");
  if (!anyOpen) state.lastFocusBeforeModal = document.activeElement;
  modal.hidden = false;
  document.body.classList.add("modal-open");
  requestAnimationFrame(() => {
    if (modal.hidden) return;
    const preferred = modal.querySelector("[data-autofocus]");
    const focusable = preferred || modal.querySelector("input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])") || modal.querySelector("button:not([disabled]), a[href]");
    if (focusable) { try { focusable.focus({ preventScroll: true }); } catch (e) { focusable.focus(); } }
  });
}
function closeModal(id) {
  const modal = typeof id === "string" ? document.getElementById(id) : id;
  if (!modal || modal.hidden) return;
  modal.hidden = true;
  if (modalCleanups[modal.id]) { try { modalCleanups[modal.id](); } catch (e) { /* ignore cleanup errors */ } }
  if (!document.querySelector(".modal-backdrop:not([hidden])")) {
    document.body.classList.remove("modal-open");
    if (state.lastFocusBeforeModal && state.lastFocusBeforeModal.isConnected) {
      try { state.lastFocusBeforeModal.focus({ preventScroll: true }); } catch (e) { /* fine */ }
    }
    state.lastFocusBeforeModal = null;
  }
}
function dismissModal(modal) {
  if (!modal || modal.hidden) return;
  if (modal.id === "confirm-modal") { resolveConfirm(false); return; }
  closeModal(modal.id);
}
function trapFocus(e) {
  const open = Array.from(document.querySelectorAll(".modal-backdrop:not([hidden])")).pop();
  if (!open) return;
  const focusables = Array.from(open.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])')).filter((el) => el.offsetParent !== null || el === document.activeElement);
  if (!focusables.length) return;
  const first = focusables[0], last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !open.contains(active))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (active === last || !open.contains(active))) { e.preventDefault(); first.focus(); }
}

function confirmDialog(opts = {}) {
  return new Promise((resolve) => {
    if (state.confirmResolve) { const previous = state.confirmResolve; state.confirmResolve = null; previous(false); }
    state.confirmResolve = resolve;
    const { title = "Are you sure?", message = "", okLabel = "Confirm", cancelLabel = "Cancel", tone = "danger", icon = "" } = opts;
    els["confirm-title"].textContent = title;
    els["confirm-message"].textContent = message;
    els["confirm-ok"].textContent = okLabel;
    els["confirm-cancel"].textContent = cancelLabel;
    els["confirm-ok"].className = "btn " + (tone === "danger" ? "btn-danger" : "btn-primary");
    els["confirm-icon"].className = "confirm-icon" + (tone === "danger" ? "" : (tone === "neutral" ? " is-neutral" : " is-primary"));
    const iconName = icon || (tone === "danger" ? "alert" : "sparkles");
    els["confirm-icon"].innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-' + iconName + '"></use></svg>';
    openModal("confirm-modal");
  });
}
function resolveConfirm(value) {
  const resolve = state.confirmResolve;
  state.confirmResolve = null;
  if (!els["confirm-modal"].hidden) closeModal("confirm-modal");
  if (resolve) resolve(!!value);
}

/* ----------------------------------------------------- serialised work ---- */
function enqueue(task) {
  const run = state.chain.then(task, task);
  state.chain = run.then(() => undefined, () => undefined);
  return run;
}
const BUSY_PROGRESS = {
  plan: {
    eyebrow: "Mochi is thinking",
    titles: ["Reading your transcript…", "Looking for the best bits…", "Shaping the cuts…", "Tasting the plan…"],
    detail: "Reading the transcript and shaping the edit. Local models can take 30–90 seconds; longer videos take longer.",
    hint: "Nothing changes until you apply the plan.",
  },
  transcribe: {
    eyebrow: "Listening carefully",
    titles: ["Whisper is writing down the words…", "Listening for the next sentence…", "Adding word timestamps…"],
    detail: "Speech-to-text runs locally on this PC. Long videos can take a few minutes.",
    hint: "You can leave this tab open.",
  },
  export: {
    eyebrow: "Cooking your video",
    titles: ["Chopping and arranging the clips…", "Grading colour and fading in…", "Burning captions and mixing sound…", "Serving it fresh…"],
    detail: "FFmpeg is rendering the final MP4 from your timeline.",
    hint: "Keep this tab open — long edits take a little longer.",
  },
};
function stopBusyTicker() { if (state.busyTimer) { clearInterval(state.busyTimer); state.busyTimer = null; } }
function startBusyTicker(busy) {
  stopBusyTicker();
  const info = busy && BUSY_PROGRESS[busy.kind];
  if (!info) return;
  busy.startedAt = Date.now();
  const paint = () => {
    if (!state.busy || state.busy !== busy) return;
    const elapsed = Math.floor((Date.now() - busy.startedAt) / 1000);
    const titleEl = document.getElementById("progress-title");
    const elapsedEl = document.getElementById("progress-elapsed");
    if (titleEl) titleEl.textContent = info.titles[Math.floor(elapsed / 4.2) % info.titles.length];
    if (elapsedEl) elapsedEl.textContent = elapsed + "s elapsed · " + info.hint;
  };
  paint();
  state.busyTimer = setInterval(paint, 500);
}

/* ----------------------------------------------------- loading flow ------- */
function showBootError(err) {
  document.body.dataset.view = "loading";
  els["boot"].hidden = false;
  els["boot"].classList.add("is-error");
  const msg = err && err.message ? err.message : String(err || "Unknown error");
  els["boot-note"].textContent = "Mochi ran into a snag while waking up.\n" + msg + "\nMake sure the server is still running, then try again.";
  els["boot-retry"].hidden = false;
}
function hideBoot() { els["boot"].hidden = true; els["boot"].classList.remove("is-error"); els["boot-retry"].hidden = true; }

async function refreshProjectsData() {
  try {
    const data = await api("/api/projects");
    state.projects = (data && data.projects) || [];
    if (state.popoverOpen) renderProjectPopover();
  } catch (e) { /* the picker keeps its cached list */ }
}


/* ---------------------------------------------------- timeline maths ----- */
function recomputeTimeline() {
  let acc = 0;
  const ranges = [];
  for (const c of state.clips) {
    const speed = Number(c.speed) || 1;
    const d = Math.max(0, (Number(c.end) - Number(c.start)) / speed);
    ranges.push({ start: round(acc, 3), end: round(acc + d, 3), duration: d });
    acc += d;
  }
  state.timelineRanges = ranges;
  state.duration = round(acc, 3);
  state.playhead = clamp(state.playhead, 0, state.duration);
}

/* Which clip (and where in it) sits under an output-timeline time. */
function clipAtTime(t) {
  const n = state.clips.length;
  if (!n) return null;
  const tt = clamp(t, 0, state.duration);
  for (let i = 0; i < n; i++) {
    const r = state.timelineRanges[i];
    if (tt >= r.start - 1e-9 && tt < r.end - 1e-9) return { index: i, local: Math.max(0, tt - r.start) };
  }
  const last = n - 1;
  return { index: last, local: state.timelineRanges[last].duration };
}

function clipAtTimeIndex(t) {
  const n = state.clips.length;
  if (!n) return -1;
  const tt = clamp(t, 0, state.duration);
  for (let i = 0; i < n; i++) {
    const r = state.timelineRanges[i];
    if (tt >= r.start - 1e-9 && tt < r.end - 1e-9) return i;
  }
  return n - 1;
}

const MIN_SPLIT_SECONDS = 0.08;
function splitTargetAtPlayhead() {
  const loc = clipAtTime(state.playhead);
  if (!loc) return null;
  const clip = state.clips[loc.index];
  if (!clip) return null;
  const speed = Number(clip.speed) || 1;
  const sourceTime = round(clip.start + loc.local * speed, 3);
  if (sourceTime <= clip.start + MIN_SPLIT_SECONDS || sourceTime >= clip.end - MIN_SPLIT_SECONDS) return null;
  return { clip, index: loc.index, sourceTime, timelineTime: state.timelineRanges[loc.index].start + loc.local };
}

function toneClass(mediaId) {
  let h = 0;
  for (const ch of String(mediaId || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return "tone-" + (h % 5);
}
function validateSelectionState() {
  if (state.selectedClipId && !state.clips.some((c) => c.id === state.selectedClipId)) state.selectedClipId = null;
  if (state.previewMediaId) { const m = mediaById(state.previewMediaId); if (!m || m.kind !== "video") state.previewMediaId = null; }
  state.playhead = clamp(state.playhead, 0, state.duration);
}

/* -------------------------------------------------------------- saving --- */
function renderSaveStatus() {
  if (!state.project || !els["save-status"]) return;
  const el = els["save-status"];
  let stage = "saved", label = "All changes saved";
  if (state.save.error) { stage = "error"; label = "Save failed — click to retry"; }
  else if (state.save.saving) { stage = "saving"; label = "Saving…"; }
  else if (state.save.dirty || state.save.timer) { stage = "dirty"; label = "Unsaved changes…"; }
  el.dataset.state = stage;
  els["save-status-text"].textContent = label;
  if (state.save.error) el.title = "Last error: " + state.save.error + ". Click to retry.";
  else if (state.save.savedAt) el.title = "Saved automatically at " + new Date(state.save.savedAt).toLocaleTimeString() + ". Click to save now.";
  else el.title = "Changes save automatically. Click to save now.";
}

function clipsChanged(delay = 650) {
  if (!state.project) return;
  state.clipsRev++;
  state.save.dirty = true;
  state.save.error = null;
  if (state.save.timer) clearTimeout(state.save.timer);
  state.save.timer = setTimeout(() => {
    state.save.timer = null;
    enqueue(doClipSave).catch((err) => { console.error("Clip save failed", err); });
  }, Math.max(0, delay));
  renderSaveStatus();
}

/* Runs inside the serialised chain: PATCH {clips:[...]} for the current project. */
async function doClipSave() {
  if (state.save.timer) { clearTimeout(state.save.timer); state.save.timer = null; }
  if (!state.save.dirty && !state.save.error) return true;
  if (!state.projectId) return true;
  const pid = state.projectId;
  const rev = state.clipsRev;
  state.save.dirty = false;
  state.save.error = null;
  state.save.saving = true;
  renderSaveStatus();
  try {
    const payload = await api("/api/projects/" + encodeURIComponent(pid), { method: "PATCH", body: { clips: deepClone(state.clips) } });
    if (state.projectId !== pid) return true;
    state.save.saving = false;
    state.save.savedAt = Date.now();
    if (state.clipsRev === rev) {
      state.project = payload;
      state.clips = deepClone(payload.clips || []);
      recomputeTimeline();
      validateSelectionState();
      ensurePreviewSource();
      renderTimeline(); syncInspector(); updatePlayheadUI(); renderHeader(); renderSaveStatus();
    } else {
      state.save.dirty = true;
      state.project = Object.assign({}, payload, { clips: deepClone(state.clips), duration: state.duration });
      if (!state.save.timer) {
        state.save.timer = setTimeout(() => { state.save.timer = null; enqueue(doClipSave).catch(() => {}); }, 250);
      }
      renderSaveStatus();
    }
    return true;
  } catch (err) {
    if (state.projectId !== pid) return true;
    state.save.saving = false;
    state.save.dirty = true;
    state.save.error = err && err.message ? err.message : String(err);
    renderSaveStatus();
    showToast({ type: "error", title: "Couldn’t save your changes", message: state.save.error + "\nYour edits are still here — click the save status to retry.", duration: 9000 });
    return false;
  }
}

async function savePendingNow() {
  if (state.save.timer) { clearTimeout(state.save.timer); state.save.timer = null; }
  const ok = await enqueue(async () => {
    if (state.save.dirty || state.save.error) { state.save.dirty = true; return await doClipSave(); }
    return true;
  });
  return ok !== false;
}

/* Adopt a project payload the server just returned. All local edits are saved at this point. */
function adoptServerPayload(payload, opts = {}) {
  if (!payload || payload.id !== state.projectId) return;
  state.project = payload;
  state.clips = deepClone(payload.clips || []);
  state.clipsRev++;
  if (state.save.timer) { clearTimeout(state.save.timer); state.save.timer = null; }
  state.save.dirty = false; state.save.error = null; state.save.saving = false; state.save.savedAt = Date.now();
  recomputeTimeline();
  validateSelectionState();
  renderHeader(); renderSaveStatus(); renderTimeline(); syncInspector(); renderPlanArea(); syncPreviewChrome(); applyPreviewFilter(); syncAskChrome();
  ensurePreviewSource();
  if (opts.full !== false) renderSidebar();
  updateRelativeTimes();
}

/* ------------------------------------------------------------- loading --- */
function showWelcome() {
  state.project = null; state.projectId = null; state.clips = []; state.timelineRanges = []; state.duration = 0;
  state.selectedClipId = null; state.previewMediaId = null; state.playhead = 0; state.uploads = [];
  state.transcriptLines = null; state.transcriptMissing = []; state.transcriptLoading = false; state.transcriptError = null;
  state.save = { timer: null, dirty: false, saving: false, error: null, savedAt: null };
  state.following = false; state.pendingAutoplay = false; state.followIndex = -1;
  try { els["preview-video"].pause(); } catch (e) { /* no video yet */ }
  document.body.dataset.view = "welcome";
  hideBoot();
  closePopover();
  els["current-project-name"].textContent = "No project";
  document.title = "MochiCut — your local-first AI video editing pet";
  if (!els["welcome-name"].value) els["welcome-name"].value = "My first video";
  renderHeader();
  setTimeout(() => { try { els["welcome-name"].focus({ preventScroll: true }); els["welcome-name"].select(); } catch (e) { /* fine */ } }, 80);
}

function enterProject(payload) {
  stopBusyTicker();
  state.busy = null;
  state.project = payload;
  state.projectId = payload.id;
  state.clips = deepClone(payload.clips || []);
  state.clipsRev++;
  state.save = { timer: null, dirty: false, saving: false, error: null, savedAt: Date.now() };
  state.transcriptLines = null; state.transcriptMissing = []; state.transcriptLoading = false; state.transcriptError = null;
  state.uploads = []; state.skillDraft = ""; state.skillFormOpen = false;
  state.following = false; state.followIndex = -1; state.pendingAutoplay = false; state.previewPendingSeek = null;
  state.playhead = 0;
  const firstClip = state.clips[0] || null;
  const firstVideo = (payload.media || []).find((m) => m.kind === "video") || null;
  state.selectedClipId = firstClip ? firstClip.id : null;
  state.previewMediaId = firstClip ? firstClip.media_id : (firstVideo ? firstVideo.id : null);
  recomputeTimeline();
  validateSelectionState();
  if (firstClip) state.selectedClipId = firstClip.id;
  state.playhead = 0;
  // Prompt draft: saved draft first, else the prompt behind the last plan.
  let draft = state.promptDrafts[payload.id];
  if (draft == null) { draft = (payload.last_plan && payload.last_plan.prompt) || ""; if (draft) state.promptDrafts[payload.id] = draft; }
  state.promptDraft = draft || "";
  els["prompt-input"].value = state.promptDraft;
  // Reset the video element cleanly before loading the new project’s preview.
  const v = els["preview-video"];
  try { v.pause(); } catch (e) { /* ignore */ }
  v.removeAttribute("src"); delete v.dataset.mediaId; try { v.load(); } catch (e) { /* ignore */ }
  els["preview-loading"].hidden = true;
  document.body.dataset.view = "editor";
  hideBoot();
  closePopover();
  document.title = payload.name + " — MochiCut";
  renderEverything();
  if (state.previewMediaId) {
    const clip = selectedClip();
    const startAt = clip && clip.media_id === state.previewMediaId ? clip.start : 0;
    loadPreviewMedia(state.previewMediaId, startAt);
  } else {
    clearPreviewVideo();
  }
  loadTranscriptLines(payload.id);
  if (!state.skills && !state.skillsLoading) loadSkills();
}

async function openProject(id, opts = {}) {
  if (state.busy) { showToast({ type: "info", title: "Mochi is busy", message: "One moment — finish the current step before switching projects." }); return false; }
  if (state.projectId === id && state.project) { closePopover(); return true; }
  if (state.projectId) {
    const saved = await savePendingNow();
    if (!saved) return false;
  }
  try {
    const payload = await api("/api/projects/" + encodeURIComponent(id));
    enterProject(payload);
    return true;
  } catch (err) {
    if (opts.initial) showBootError(err);
    else showErrorToast("Couldn’t open that project", err);
    return false;
  }
}

/* Serialised, busy-aware wrapper for any server mutation. Saves clip edits first. */
async function runBusy(busy, fn, opts = {}) {
  if (state.busy) return { ok: false, skipped: true };
  state.busy = busy;
  startBusyTicker(busy);
  refreshEverything();
  let result;
  let error = null;
  try {
    result = await enqueue(async () => {
      if (state.save.dirty || state.save.error || state.save.timer) {
        state.save.dirty = true;
        const saved = await doClipSave();
        if (!saved) throw new SaveFailedError("Could not save your latest changes.");
      }
      return await fn();
    });
  } catch (err) {
    error = err;
    if (!(err instanceof SaveFailedError)) showToast({ type: "error", title: opts.errorTitle || "That didn’t work", message: err && err.message ? err.message : String(err), duration: 9000 });
  } finally {
    stopBusyTicker();
    state.busy = null;
    refreshEverything();
  }
  return { ok: !error, result, error, skipped: false };
}

/* ------------------------------------------------------- project picker -- */
function renderProjectPopover() {
  const list = els["project-list"];
  if (!list) return;
  if (!state.projects.length) {
    list.innerHTML = '<div class="project-list-empty">No projects yet — create your first one.</div>';
    return;
  }
  list.innerHTML = state.projects.map((p) => {
    const current = p.id === state.projectId;
    const clips = Number(p.clip_count) || 0;
    return '<div class="project-row' + (current ? " is-current" : "") + '" data-project-row="' + esc(p.id) + '">' +
      '<button type="button" class="project-row-main" role="option" aria-selected="' + (current ? "true" : "false") + '" data-project-open="' + esc(p.id) + '" title="' + esc(p.name) + '">' +
      '<span class="project-row-name">' + esc(p.name) + '</span>' +
      '<span class="project-row-meta">' + clips + " clip" + (clips === 1 ? "" : "s") + " · " + fmtSpan(p.duration || 0) + " · " + esc(relativeTime(p.updated_at)) + '</span>' +
      '</button>' +
      '<button type="button" class="icon-btn" data-project-rename="' + esc(p.id) + '" aria-label="Rename ' + esc(p.name) + '" title="Rename project"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-edit"></use></svg></button>' +
      '<button type="button" class="icon-btn danger" data-project-delete="' + esc(p.id) + '" aria-label="Delete ' + esc(p.name) + '" title="Delete project"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-trash"></use></svg></button>' +
      '</div>';
  }).join("");
}
function closePopover() {
  if (!els["project-popover"]) return;
  els["project-popover"].hidden = true;
  els["project-picker-btn"].setAttribute("aria-expanded", "false");
  state.popoverOpen = false;
}
function toggleProjectPopover(force) {
  if (state.busy) { showToast({ type: "info", title: "Mochi is busy", message: "One moment — finish the current step before switching projects." }); return; }
  const shouldOpen = typeof force === "boolean" ? force : els["project-popover"].hidden;
  if (!shouldOpen) { closePopover(); return; }
  els["project-popover"].hidden = false;
  state.popoverOpen = true;
  els["project-picker-btn"].setAttribute("aria-expanded", "true");
  renderProjectPopover();
  refreshProjectsData();
}

function openProjectModal(mode, project) {
  state.projectModal = { mode, projectId: project ? project.id : null };
  els["project-modal-title"].textContent = mode === "rename" ? "Rename project" : "Start a fresh project";
  els["project-modal-sub"].textContent = mode === "rename" ? "Give this edit a new name." : "Give it a name you’ll recognise later.";
  els["project-submit-label"].textContent = mode === "rename" ? "Save name" : "Create project";
  els["project-submit-btn"].disabled = false;
  els["project-submit-btn"].classList.remove("is-busy");
  els["project-name-input"].value = mode === "rename" && project ? project.name : "Untitled edit";
  els["project-name-input"].classList.remove("is-invalid");
  openModal("project-modal");
  requestAnimationFrame(() => { try { els["project-name-input"].focus(); els["project-name-input"].select(); } catch (e) { /* fine */ } });
}

async function createProjectFlow(name, opts = {}) {
  if (state.busy) return false;
  const res = await runBusy({ kind: "project" }, async () => {
    const payload = await api("/api/projects", { method: "POST", body: { name } });
    await refreshProjectsData();
    enterProject(payload);
    return payload;
  }, { errorTitle: "Couldn’t create the project" });
  if (!res.ok) return false;
  if (!opts.fromWelcome) closeModal("project-modal");
  showToast({ type: "success", title: "Fresh project, fresh cuts", message: "“" + name + "” is ready. Add a video in Media to get started." });
  return true;
}

async function renameProjectFlow(id, name) {
  if (state.busy) return false;
  const res = await runBusy({ kind: "project" }, async () => {
    const payload = await api("/api/projects/" + encodeURIComponent(id), { method: "PATCH", body: { name } });
    await refreshProjectsData();
    if (id === state.projectId) adoptServerPayload(payload, { full: true });
    return payload;
  }, { errorTitle: "Couldn’t rename the project" });
  if (!res.ok) return false;
  closeModal("project-modal");
  showToast({ type: "success", title: "Renamed", message: "Now called “" + name + "”." });
  return true;
}

async function handleProjectFormSubmit(e) {
  e.preventDefault();
  const modal = state.projectModal;
  if (!modal || state.busy) return;
  const btn = els["project-submit-btn"];
  if (btn.disabled) return;
  const name = (els["project-name-input"].value || "").trim() || (modal.mode === "rename" ? "Untitled" : "Untitled edit");
  btn.disabled = true; btn.classList.add("is-busy");
  const label = els["project-submit-label"];
  const before = label.textContent;
  label.textContent = modal.mode === "rename" ? "Saving…" : "Creating…";
  let ok = false;
  if (modal.mode === "rename" && modal.projectId) ok = await renameProjectFlow(modal.projectId, name);
  else ok = await createProjectFlow(name);
  btn.disabled = false; btn.classList.remove("is-busy");
  if (!ok) { label.textContent = before; els["project-submit-btn"].disabled = false; }
}

async function handleWelcomeSubmit(e) {
  e.preventDefault();
  if (state.busy) return;
  const btn = els["welcome-submit"];
  if (btn.disabled) return;
  const name = (els["welcome-name"].value || "").trim() || "My first video";
  btn.disabled = true; btn.classList.add("is-busy");
  await createProjectFlow(name, { fromWelcome: true });
  btn.disabled = false; btn.classList.remove("is-busy");
}

async function confirmDeleteProject(id) {
  if (state.busy) return;
  const p = state.projects.find((x) => x.id === id) || (state.projectId === id ? state.project : null);
  if (!p) return;
  const clips = Number(p.clip_count) || 0;
  const ok = await confirmDialog({
    title: "Delete “" + p.name + "”?",
    message: "This removes the project, its " + clips + " clip(s), imported media copies, transcripts and exports from this PC. Original files in your inbox stay where they are. This cannot be undone.",
    okLabel: "Delete project", tone: "danger", icon: "alert",
  });
  if (!ok) return;
  const res = await runBusy({ kind: "project" }, async () => {
    await api("/api/projects/" + encodeURIComponent(id), { method: "DELETE" });
    await refreshProjectsData();
    if (state.projectId === id) {
      if (state.projects.length) {
        const payload = await api("/api/projects/" + encodeURIComponent(state.projects[0].id));
        enterProject(payload);
      } else {
        showWelcome();
      }
    }
    return true;
  }, { errorTitle: "Couldn’t delete the project" });
  if (res.ok) showToast({ type: "success", title: "Project deleted", message: "“" + p.name + "” is gone from this PC." });
}


/* ---------------------------------------------------------- rendering ---- */
function refreshEverything() {
  if (!state.project) { renderHeader(); return; }
  renderHeader();
  renderSaveStatus();
  renderSidebar();
  renderTimeline();
  syncInspector();
  renderPlanArea();
  syncPreviewChrome();
  applyPreviewFilter();
  syncAskChrome();
  updateRelativeTimes();
}

function renderEverything() { refreshEverything(); }

function renderHeader() {
  const p = state.project;
  els["current-project-name"].textContent = p ? p.name : "No project";
  document.title = p ? p.name + " — MochiCut" : "MochiCut — your local-first AI video editing pet";
  const busy = !!state.busy;
  const exporting = !!(busy && state.busy.kind === "export");
  const noClips = !p || !state.clips.length;
  const btn = els["export-btn"];
  btn.disabled = !p || noClips || busy;
  btn.classList.toggle("is-busy", exporting);
  els["export-btn-label"].textContent = exporting ? "Exporting…" : "Export";
  btn.title = !p ? "Open a project first" : (noClips ? "Add a clip to the timeline first" : (busy ? "Mochi is busy — one moment" : "Export the timeline to an MP4"));
  els["project-picker-btn"].setAttribute("aria-disabled", busy ? "true" : "false");
  document.body.classList.toggle("is-busy", busy);
}

function syncAskChrome() {
  const p = state.project;
  const busy = !!state.busy;
  const planning = !!(busy && state.busy.kind === "plan");
  const transcribing = !!(busy && state.busy.kind === "transcribe");
  const askBtn = els["ask-btn"];
  askBtn.disabled = busy || !p;
  askBtn.classList.toggle("is-busy", planning);
  els["ask-btn-label"].textContent = planning ? "Mochi is thinking…" : "Ask Mochi";
  const vids = p ? (p.media || []).filter((m) => m.kind === "video") : [];
  const tbtn = els["transcribe-btn"];
  tbtn.disabled = busy || !p || !vids.length;
  tbtn.classList.toggle("is-busy", transcribing);
  els["transcribe-label"].textContent = transcribing ? "Transcribing…" : "Transcribe";
  const missing = vids.filter((m) => !m.has_transcript).length;
  tbtn.title = !vids.length ? "Add a video first" : (missing ? "Transcribe " + missing + " video(s) locally with Whisper" : "All videos are transcribed — click to re-transcribe with Whisper");
  for (const chip of $$(".chip-suggest", els["prompt-suggestions"])) chip.disabled = busy;
}

function updateRelativeTimes() {
  for (const el of $$("[data-relative-ts]")) {
    const next = relativeTime(el.dataset.relativeTs);
    if (next) el.textContent = next;
  }
}

/* ------------------------------------------------------------ sidebar ---- */
function renderSidebar() {
  if (!state.project) return;
  const tab = state.sidebarTab;
  for (const btn of $$(".tab")) {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
    btn.tabIndex = active ? 0 : -1;
  }
  const mediaCount = (state.project.media || []).length;
  els["tab-count-media"].textContent = String(mediaCount);
  els["tab-count-media"].hidden = mediaCount === 0;
  const loadedCount = (state.project.loaded_skills || []).length;
  els["tab-count-skills"].textContent = String(loadedCount);
  els["tab-count-skills"].hidden = loadedCount === 0;
  els["sidebar-body"].setAttribute("aria-labelledby", "tab-" + tab);
  let html = "";
  if (tab === "media") html = mediaTabHTML();
  else if (tab === "skills") html = skillsTabHTML();
  else html = activityTabHTML();
  const scroller = els["sidebar-body"];
  const keep = scroller.scrollTop;
  scroller.innerHTML = html;
  scroller.scrollTop = keep;
  wireSidebar();
}

function wireSidebar() {
  for (const v of $$(".media-thumb video", els["sidebar-body"])) {
    v.addEventListener("error", () => { try { v.remove(); } catch (e) { /* ignore */ } }, { once: true });
  }
}

function mediaTabHTML() {
  const media = (state.project && state.project.media) || [];
  const maxMb = Number(state.settings && state.settings.limits && state.settings.limits.max_upload_mb) || 8000;
  const maxLabel = maxMb >= 1000 ? (maxMb / 1000).toFixed(maxMb % 1000 === 0 ? 0 : 1) + " GB" : maxMb + " MB";
  const uploads = state.uploads || [];
  let html = '<div class="media-tab">';
  html += '<div class="side-head"><div><h2 class="side-title">Media</h2><p class="side-sub">Your videos stay on this PC.</p></div><button class="btn btn-soft btn-sm" id="media-add-btn" type="button" title="Add videos to this project"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-plus"></use></svg> Add</button></div>';
  html += '<div class="dropzone" id="media-dropzone" role="button" tabindex="0" aria-label="Add media: drop videos here or press Enter to browse files">' +
    '<span class="dropzone-icon" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-upload"></use></svg></span>' +
    '<span class="dropzone-title">Drop videos here <span>or click to browse</span></span>' +
    '<span class="dropzone-hint">MP4, MOV, WebM… up to ' + esc(maxLabel) + ' · never uploaded</span>' +
    '</div>';
  if (uploads.length) {
    html += '<div class="upload-list">' + uploads.map((u) => {
      const pct = Math.round(clamp(u.progress, 0, 1) * 100);
      return '<div class="upload-row" data-upload-id="' + u.id + '"><div class="upload-top"><span class="upload-name">' + esc(u.name) + '</span><span class="upload-pct">' + (pct >= 100 ? "finishing…" : pct + "%") + '</span></div><div class="upload-bar"><span style="width:' + pct + '%"></span></div></div>';
    }).join("") + '</div>';
  }
  if (!media.length && !uploads.length) {
    html += '<div class="empty-note"><strong>No media yet</strong>Drop a video above, or click to browse. Your original file is copied into the project folder.</div>';
  }
  html += '<div class="media-list">' + media.map(mediaCardHTML).join("") + '</div>';
  html += '</div>';
  return html;
}

function mediaCardHTML(m) {
  const isVideo = m.kind === "video";
  const previewing = state.previewMediaId === m.id;
  const busy = !!state.busy;
  const iconName = m.kind === "audio" ? "music" : (m.kind === "image" ? "image" : "film");
  const canAdd = isVideo && (Number(m.duration) || 0) > 0.05;
  const thumbInner = isVideo
    ? '<video muted playsinline preload="metadata" src="' + esc(mediaFileUrl(state.projectId, m.id)) + '#t=0.1" tabindex="-1" aria-hidden="true"></video>' +
      '<span class="media-kind-icon" aria-hidden="true"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-' + iconName + '"></use></svg></span>' +
      '<span class="media-duration">' + esc(fmtTime(m.duration, true)) + '</span>' +
      '<span class="media-play" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-play"></use></svg></span>'
    : '<span class="media-kind-icon" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-' + iconName + '"></use></svg></span>' +
      (Number(m.duration) > 0 ? '<span class="media-duration">' + esc(fmtTime(m.duration, true)) + '</span>' : "");
  const metaBits = [];
  if (isVideo && m.width && m.height) metaBits.push(esc(m.width + "×" + m.height));
  if (Number(m.duration) > 0) metaBits.push(esc(fmtSpan(m.duration)));
  if (!isVideo) metaBits.push(esc(m.kind || "file"));
  const badges = [];
  if (isVideo) badges.push(m.has_transcript
    ? '<span class="pill pill-mint" title="Whisper transcript is ready"><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg> Transcribed</span>'
    : '<span class="pill pill-ghost">No transcript</span>');
  if (!isVideo) badges.push('<span class="pill pill-butter">Video only for now</span>');
  return '<article class="media-card' + (previewing ? " is-previewing" : "") + '" data-media-card="' + esc(m.id) + '">' +
    '<div class="media-top">' +
      '<button type="button" class="media-thumb" data-media-preview="' + esc(m.id) + '" aria-label="Preview ' + esc(m.name) + '" title="Preview ' + esc(m.name) + '">' + thumbInner + '</button>' +
      '<div class="media-info">' +
        '<button type="button" class="media-name" data-media-preview="' + esc(m.id) + '" title="' + esc(m.name) + '">' + esc(m.name) + '</button>' +
        '<div class="media-meta">' + metaBits.join(' <span class="dot">·</span> ') + '</div>' +
        '<div class="media-badges">' + badges.join("") + '</div>' +
      '</div>' +
    '</div>' +
    '<div class="media-actions">' +
      '<button type="button" class="btn btn-soft btn-xs" data-media-add="' + esc(m.id) + '"' + ((busy || !canAdd) ? " disabled" : "") + ' title="' + (canAdd ? "Add this video to the end of the timeline" : (isVideo ? "This video has no readable duration" : "Only videos can go on the timeline in v0.1")) + '"><svg class="icon icon-xs" aria-hidden="true"><use href="#i-plus"></use></svg> Add to timeline</button>' +
      '<button type="button" class="icon-btn" data-media-remove="' + esc(m.id) + '" aria-label="Remove ' + esc(m.name) + '" title="Remove media"' + (busy ? " disabled" : "") + '><svg class="icon icon-sm" aria-hidden="true"><use href="#i-trash"></use></svg></button>' +
    '</div>' +
  '</article>';
}

function skillsTabHTML() {
  const p = state.project;
  const busy = !!state.busy;
  const loaded = (p && p.loaded_skills) || [];
  let html = '<div class="skills-tab">';
  html += '<div class="side-head"><div><h2 class="side-title">Skills</h2><p class="side-sub">Playbooks that teach Mochi a style.</p></div><span class="pill pill-mint" title="Skills loaded into this project">' + loaded.length + ' loaded</span></div>';
  if (state.skillsError && !state.skills) {
    html += '<div class="side-error"><p>Couldn’t load the skill library.<br>' + esc(state.skillsError) + '</p><button class="btn btn-soft btn-sm" type="button" data-skills-retry>Try again</button></div></div>';
    return html;
  }
  if (!state.skills) {
    html += '<div class="side-loading"><span class="spinner" aria-hidden="true"></span> Reading Mochi’s playbooks…</div></div>';
    return html;
  }
  html += '<div class="skill-list">';
  for (const sk of state.skills) {
    const isLoaded = loaded.includes(sk.id);
    const pendingId = busy && state.busy.kind === "skill" ? state.busy.skillId : null;
    const pending = pendingId === sk.id;
    const disabled = busy ? " disabled" : "";
    const btnClass = pending ? (isLoaded ? "btn-soft" : "btn-primary") : (isLoaded ? "btn-soft" : "btn-primary");
    const btnText = pending ? (isLoaded ? "Unloading…" : "Loading…") : (isLoaded ? "Unload" : "Load");
    const triggers = (sk.triggers || []).slice(0, 4);
    html += '<article class="skill-card' + (isLoaded ? " is-loaded" : "") + '" data-skill-card="' + esc(sk.id) + '">' +
      '<div class="skill-top"><div class="skill-title-wrap"><h3 class="skill-title">' + esc(sk.title || sk.id) + '</h3>' +
      '<div class="skill-tags"><code class="skill-id">' + esc(sk.id) + '</code>' +
      (sk.builtin ? '<span class="pill pill-butter">Built-in</span>' : '<span class="pill pill-lilac">Yours</span>') +
      (isLoaded ? '<span class="pill pill-mint">Loaded</span>' : "") + '</div></div>' +
      '<button type="button" class="btn ' + btnClass + ' btn-sm' + (pending ? " is-busy" : "") + '" data-skill-toggle="' + esc(sk.id) + '"' + disabled + '>' + btnText + '</button></div>' +
      '<p class="skill-desc">' + esc(sk.description || "") + '</p>' +
      (triggers.length ? '<div class="skill-triggers">' + triggers.map((t) => '<span class="skill-trigger">' + esc(t) + '</span>').join("") + '</div>' : "") +
      '<div class="skill-foot"><details class="skill-details"><summary>Read playbook</summary><pre>' + esc(sk.content || "") + '</pre></details>' +
      (!sk.builtin ? '<button type="button" class="link-btn danger" data-skill-delete="' + esc(sk.id) + '"' + disabled + '>Delete</button>' : "") +
      '</div></article>';
  }
  html += '</div>';
  html += '<div class="skill-import' + (state.skillFormOpen ? " is-open" : "") + '">' +
    '<button type="button" class="skill-import-toggle" id="skill-import-toggle" aria-expanded="' + (state.skillFormOpen ? "true" : "false") + '" aria-controls="skill-import-body"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-plus"></use></svg> Add a custom skill</button>';
  if (state.skillFormOpen) {
    html += '<div class="skill-import-body" id="skill-import-body">' +
      '<p class="field-hint">Paste a SKILL.md playbook. Front matter is optional — start with <code>---</code> to set name, title and triggers.</p>' +
      '<textarea id="skill-markdown" class="textarea mono" rows="8" spellcheck="false" aria-label="Custom skill markdown" placeholder="--- name: my-skill ... --- Then write your instructions">' + esc(state.skillDraft) + '</textarea>' +
      '<div class="skill-import-actions"><button type="button" class="btn btn-ghost btn-xs" id="skill-template-btn"' + (busy ? " disabled" : "") + '>Insert starter template</button>' +
      '<div class="right"><button type="button" class="btn btn-primary btn-sm" id="skill-import-btn"' + (busy ? " disabled" : "") + '>Import skill</button></div></div>' +
      '</div>';
  }
  html += '</div></div>';
  return html;
}

function exportUrlFor(pid, e) {
  return e.url || ("/api/projects/" + encodeURIComponent(pid) + "/exports/" + encodeURIComponent(e.filename));
}

function activityTabHTML() {
  const p = state.project;
  const busy = !!state.busy;
  const exportsList = (p.exports || []).slice().reverse();
  const activity = (p.activity || []).slice().reverse();
  let html = '<div class="activity-tab">';
  html += '<div class="side-head"><div><h2 class="side-title">Activity</h2><p class="side-sub">What Mochi has been up to.</p></div><button class="icon-btn" id="activity-refresh" type="button" title="Refresh activity" aria-label="Refresh activity"' + (busy ? " disabled" : "") + '><svg class="icon icon-sm" aria-hidden="true"><use href="#i-refresh"></use></svg></button></div>';
  if (exportsList.length) {
    html += '<div class="exports-box"><h3>Your exports</h3>' + exportsList.map((e) => {
      const url = exportUrlFor(state.projectId, e);
      return '<a class="export-link" href="' + esc(url) + '" download="' + esc(e.filename) + '" title="Download ' + esc(e.filename) + '"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-download"></use></svg><span class="export-link-name">' + esc(e.filename) + '</span><span class="export-link-meta">' + esc((e.width || 0) + "×" + (e.height || 0)) + " · " + fmtBytes(e.bytes) + '</span></a>';
    }).join("") + '</div>';
  }
  if (!activity.length) {
    html += '<div class="empty-note"><strong>No activity yet</strong>Import a clip and the story starts here.</div></div>';
    return html;
  }
  html += '<ol class="activity-list">';
  for (const a of activity) {
    const kind = activityIconByKind[a.kind] ? a.kind : "info";
    const icon = activityIconByKind[kind] || "sparkles";
    html += '<li class="activity-item kind-' + kind + '"><span class="activity-icon" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-' + icon + '"></use></svg></span>' +
      '<div class="activity-copy"><p class="activity-message">' + esc(a.message || "") + '</p><time class="activity-time" datetime="' + esc(a.ts || "") + '" data-relative-ts="' + esc(a.ts || "") + '" title="' + esc(fmtDateTime(a.ts)) + '">' + esc(relativeTime(a.ts)) + '</time></div></li>';
  }
  html += '</ol></div>';
  return html;
}

/* ------------------------------------------------------- transcript ----- */
async function loadTranscriptLines(pid) {
  if (!pid || pid !== state.projectId) return;
  state.transcriptLoading = true;
  state.transcriptError = null;
  state.transcriptFor = pid;
  if (!state.busy) renderPlanArea();
  try {
    const data = await api("/api/projects/" + encodeURIComponent(pid) + "/transcript");
    if (state.projectId !== pid) return;
    state.transcriptLines = data.lines || [];
    state.transcriptMissing = data.missing || [];
    state.transcriptError = null;
  } catch (err) {
    if (state.projectId !== pid) return;
    state.transcriptError = err && err.message ? err.message : String(err);
    state.transcriptLines = null;
  } finally {
    if (state.projectId === pid) {
      state.transcriptLoading = false;
      if (!state.busy) renderPlanArea();
    }
  }
}

async function loadSkills(force = false) {
  if (state.skillsLoading) return;
  if (state.skills && !force) return;
  state.skillsLoading = true;
  state.skillsError = null;
  if (state.sidebarTab === "skills") renderSidebar();
  try {
    const data = await api("/api/skills");
    state.skills = (data && data.skills) || [];
    state.skillsError = null;
  } catch (err) {
    state.skillsError = err && err.message ? err.message : String(err);
  } finally {
    state.skillsLoading = false;
    if (state.project) {
      if (state.sidebarTab === "skills") renderSidebar();
      if (!state.busy) renderPlanArea();
    }
  }
}

/* ------------------------------------------------------- plan helpers ---- */
function planKey(plan) { return plan ? (plan.created_at || (plan.title + "|" + plan.total_duration + "|" + (plan.prompt || ""))) : ""; }
function getVisiblePlan() {
  const plan = state.project && state.project.last_plan;
  if (!plan) return null;
  if (state.dismissedPlans[state.projectId] === planKey(plan)) return null;
  return plan;
}
function skillTitle(id) {
  const sk = (state.skills || []).find((s) => s.id === id);
  return sk ? (sk.title || sk.id) : presetLabel(id);
}
function persistDismissed() { writeLocal(LS_DISMISSED, state.dismissedPlans); }
function persistPromptDrafts() { writeLocal(LS_PROMPTS, state.promptDrafts); }


/* ---------------------------------------------------------- plan area ---- */
function progressCardHTML(busy) {
  const info = BUSY_PROGRESS[busy.kind] || BUSY_PROGRESS.plan;
  return '<section class="progress-card panel" aria-live="polite" aria-busy="true">' +
    '<div class="progress-mascot" aria-hidden="true"><svg viewBox="0 0 120 120"><use href="#mochi"></use></svg></div>' +
    '<div class="progress-copy"><p class="eyebrow">' + esc(info.eyebrow) + '</p><h2 class="progress-title" id="progress-title">' + esc(info.titles[0]) + '</h2>' +
    '<p class="progress-detail">' + esc(info.detail) + '</p><div class="progress-track" aria-hidden="true"><span></span></div>' +
    '<p class="progress-elapsed" id="progress-elapsed">0s elapsed · ' + esc(info.hint) + '</p></div></section>';
}

function planBadgesHTML(plan) {
  const badges = [];
  const total = Number(plan.total_duration);
  if (Number.isFinite(total)) badges.push('<span class="badge"><svg class="icon" aria-hidden="true"><use href="#i-clock"></use></svg>' + esc(fmtSpan(total)) + '</span>');
  badges.push('<span class="badge"><svg class="icon" aria-hidden="true"><use href="#i-sliders"></use></svg>' + esc(aspectLabel(plan.aspect)) + '</span>');
  badges.push('<span class="badge"><svg class="icon" aria-hidden="true"><use href="#i-captions"></use></svg>' + (plan.captions ? "Captions on" : "No captions") + '</span>');
  if (plan.fit && plan.fit !== "auto") badges.push('<span class="badge">Framing: ' + esc(FIT_LABELS[plan.fit] || plan.fit) + '</span>');
  if (plan.color_preset && plan.color_preset !== "none") badges.push('<span class="badge">Colour: ' + esc(presetLabel(plan.color_preset)) + '</span>');
  if (plan.model) badges.push('<span class="badge" title="' + esc((plan.provider || "") + " · " + plan.model) + '">' + esc((plan.provider === "openai" ? "Cloud · " : "Local · ") + plan.model) + '</span>');
  return badges.join("");
}

function cutRowHTML(seg, index) {
  const speed = Number(seg.speed) || 1;
  const start = Number(seg.start) || 0;
  const end = Number(seg.end) || 0;
  const out = Math.max(0, (end - start) / speed);
  const from = seg.from_line != null ? Number(seg.from_line) : null;
  const to = seg.to_line != null ? Number(seg.to_line) : null;
  const media = mediaById(seg.media_id);
  const mediaName = media ? media.name : "Missing media";
  let text = "";
  if (Array.isArray(state.transcriptLines) && from != null && to != null) {
    text = state.transcriptLines.filter((l) => l.id >= from && l.id <= to).map((l) => l.text).join(" ");
  }
  let fallback = "";
  if (state.transcriptLoading) fallback = "Loading transcript text…";
  else if (state.transcriptError) fallback = "Transcript text is unavailable right now — the line numbers still show what is kept.";
  else if (from != null && to != null) fallback = "Kept transcript lines L" + from + (to !== from ? "–L" + to : "") + ".";
  else fallback = "Kept " + fmtSpan(out) + " from " + mediaName + ".";
  let shown = text.trim();
  const fullText = shown;
  if (shown.length > 520) shown = shown.slice(0, 517).trimEnd() + "…";
  const lineTag = from != null ? '<span class="cut-lines">L' + from + (to != null && to !== from ? "–L" + to : "") + '</span>' : "";
  const tags = [];
  if (Math.abs(speed - 1) > 0.001) tags.push('<span class="cut-tag">' + esc(fmtSpeed(speed)) + '</span>');
  if (seg.transition_in && seg.transition_in.type === "fade") tags.push('<span class="cut-tag">fade</span>');
  return '<li class="cut-row"><span class="cut-num" aria-hidden="true">' + (index + 1) + '</span><div class="cut-main"><div class="cut-top">' + lineTag +
    '<span>' + esc(mediaName) + " · " + esc(fmtTime(start, true)) + " → " + esc(fmtTime(end, true)) + '</span>' + tags.join("") +
    '<span class="cut-dur">' + esc(fmtSpan(out)) + '</span></div>' +
    (shown ? '<p class="cut-text" title="' + esc(fullText) + '">' + esc(shown) + '</p>' : '<p class="cut-text is-fallback">' + esc(fallback) + '</p>') +
    '</div></li>';
}

function planCardHTML(plan) {
  const segments = Array.isArray(plan.segments) ? plan.segments : [];
  const busy = !!state.busy;
  const applying = !!(state.busy && state.busy.kind === "apply");
  const disabled = busy ? " disabled" : "";
  let html = '<section class="plan-card panel" aria-label="Mochi’s edit plan">';
  html += '<div class="plan-head"><div class="plan-heading"><div class="plan-mascot" aria-hidden="true"><svg viewBox="0 0 120 120"><use href="#mochi"></use></svg></div>' +
    '<div><p class="eyebrow">Mochi’s plan</p><h2 class="plan-title">' + esc(plan.title || "MochiCut edit") + '</h2></div></div>' +
    '<div class="plan-badges">' + planBadgesHTML(plan) + '</div></div>';
  if (plan.summary) html += '<p class="plan-summary">' + esc(plan.summary) + '</p>';
  const checklist = Array.isArray(plan.checklist) ? plan.checklist : [];
  if (checklist.length) {
    html += '<div class="plan-section"><h3>Mochi’s checklist</h3><ul class="check-list">' + checklist.map((item) => '<li><svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg><span>' + esc(item) + '</span></li>').join("") + '</ul></div>';
  }
  const used = Array.isArray(plan.skills_used) ? plan.skills_used : [];
  if (used.length) {
    html += '<div class="plan-section"><h3>Skills in the mix</h3><div class="skill-chips">' + used.map((id) => '<span class="skill-chip" title="' + esc(id) + '"><svg class="icon" aria-hidden="true"><use href="#i-book"></use></svg>' + esc(skillTitle(id)) + '</span>').join("") + '</div></div>';
  }
  html += '<div class="plan-cuts"><div class="plan-cuts-head"><h3>Planned cuts</h3><span>' + segments.length + " cut" + (segments.length === 1 ? "" : "s") + " · " + esc(fmtSpan(Number(plan.total_duration) || 0)) + ' planned</span></div>';
  if (segments.length) html += '<ol class="cut-list">' + segments.map(cutRowHTML).join("") + '</ol>';
  else html += '<p class="plan-empty-note">This plan has no cuts yet.</p>';
  html += '</div>';
  const note = state.clips.length
    ? "Applying replaces your current timeline (" + state.clips.length + " clip" + (state.clips.length === 1 ? "" : "s") + ") and sets the look above."
    : "Applying builds your timeline and sets the look above. Nothing is rendered until you export.";
  html += '<div class="plan-foot"><p class="plan-note">' + esc(note) + '</p><div class="plan-actions">' +
    '<button type="button" class="btn btn-ghost btn-sm" data-plan-discard' + disabled + '>Discard</button>' +
    '<button type="button" class="btn btn-primary btn-sm' + (applying ? " is-busy" : "") + '" data-plan-apply' + disabled + '>' + (applying ? "Applying…" : "Apply plan") + '</button>' +
    '</div></div></section>';
  return html;
}

const GUIDE_CTA = {
  media: "Add media",
  transcribe: "Transcribe now",
  plan: "Write a prompt",
  apply: "Review plan",
  export: "Export now",
};
function guideCardHTML() {
  const p = state.project;
  const media = (p && p.media) || [];
  const videos = media.filter((m) => m.kind === "video");
  const transcribed = videos.filter((m) => m.has_transcript).length;
  const hasPlan = !!(p && p.last_plan);
  const hasClips = state.clips.length > 0;
  const hasExports = ((p && p.exports) || []).length > 0;
  const steps = [
    { key: "media", title: "Add media", small: videos.length ? videos.length + " video" + (videos.length === 1 ? "" : "s") + " ready" : "Drop in videos", done: videos.length > 0 },
    { key: "transcribe", title: "Transcribe", small: transcribed ? transcribed + " of " + videos.length + " done" : "Whisper, locally", done: videos.length > 0 && transcribed === videos.length },
    { key: "plan", title: "Ask Mochi", small: hasPlan ? "Plan is ready" : "Describe your edit", done: hasPlan },
    { key: "apply", title: "Apply plan", small: hasClips ? state.clips.length + " clip" + (state.clips.length === 1 ? "" : "s") + " on timeline" : "Review, then apply", done: hasClips },
    { key: "export", title: "Export", small: hasExports ? "MP4 is ready" : "H.264 + AAC", done: hasExports },
  ];
  let nextIdx = steps.findIndex((s) => !s.done);
  if (nextIdx < 0) nextIdx = steps.length - 1;
  const next = steps[nextIdx];
  let html = '<section class="guide-card panel" aria-label="How an edit comes together">';
  html += '<div class="guide-head"><svg class="mascot-svg guide-mascot" viewBox="0 0 120 120" aria-hidden="true"><use href="#mochi"></use></svg>' +
    '<div><h2 class="guide-title">How an edit comes together</h2><p class="guide-sub">Five little steps from raw clips to a finished video.</p></div>' +
    '<button type="button" class="btn btn-soft btn-xs guide-cta" data-guide-action="' + next.key + '">' + esc(GUIDE_CTA[next.key] || "Next step") + '</button></div>';
  html += '<ol class="guide-steps">' + steps.map((s, i) => '<li class="guide-step' + (s.done ? " is-done" : "") + (!s.done && i === nextIdx ? " is-next" : "") + '">' +
    '<span class="guide-num" aria-hidden="true">' + (s.done ? '<svg class="icon" aria-hidden="true"><use href="#i-check"></use></svg>' : String(i + 1)) + '</span>' +
    '<span class="guide-step-copy"><strong>' + esc(s.title) + '</strong><small>' + esc(s.small) + '</small></span></li>').join("") + '</ol>';
  const plan = p && p.last_plan;
  if (plan && state.dismissedPlans[p.id] === planKey(plan)) {
    const applied = hasClips && p.last_plan && (p.activity || []).some((a) => a.kind === "apply");
    html += '<div class="guide-plan-callout"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-sparkles"></use></svg><span>You’ve hidden a plan: “' + esc(plan.title || "Untitled plan") + '”.</span><button type="button" class="link-btn" data-show-plan>Show it</button></div>';
  }
  html += '</section>';
  return html;
}

function renderPlanArea() {
  const area = els["plan-area"];
  if (!area) return;
  if (!state.project) { area.innerHTML = ""; return; }
  const busy = state.busy;
  if (busy && BUSY_PROGRESS[busy.kind]) { area.innerHTML = progressCardHTML(busy); return; }
  const plan = getVisiblePlan();
  if (plan) { area.innerHTML = planCardHTML(plan); return; }
  area.innerHTML = guideCardHTML();
}

/* ----------------------------------------------------------- preview ----- */
function updatePreviewTime() {
  const v = els["preview-video"];
  if (!v) return;
  const media = mediaById(state.previewMediaId);
  const has = !!(media && media.kind === "video");
  const cur = has && Number.isFinite(v.currentTime) ? v.currentTime : 0;
  const dur = has && Number.isFinite(v.duration) && v.duration > 0 ? v.duration : (media ? Number(media.duration) || 0 : 0);
  const text = has ? fmtTime(cur, true) + " / " + fmtTime(dur, true) : "0:00.0 / 0:00.0";
  if (els["preview-time"]) els["preview-time"].textContent = text;
}

function syncPreviewChrome() {
  const v = els["preview-video"];
  if (!v) return;
  const clip = selectedClip();
  const idx = selectedClipIndex();
  const media = state.previewMediaId ? mediaById(state.previewMediaId) : null;
  const has = !!(media && media.kind === "video");
  els["preview-empty"].hidden = has;
  v.hidden = !has;
  const badge = els["preview-badge"];
  if (has && clip) {
    badge.hidden = false;
    badge.textContent = "Clip " + (idx + 1) + " / " + state.clips.length;
    els["preview-context"].textContent = "Clip " + (idx + 1) + " of " + state.clips.length + (media ? " · " + media.name : "");
  } else {
    badge.hidden = true;
    els["preview-context"].textContent = has ? "Source preview" : "No preview yet";
  }
  els["preview-media-name"].textContent = has ? (media.name + " · " + (media.width || 0) + "×" + (media.height || 0) + " · " + fmtSpan(media.duration)) : "Nothing loaded";
  updatePreviewTime();
}

function applyPreviewFilter() {
  const v = els["preview-video"];
  if (!v) return;
  const clip = selectedClip();
  let filter = "none";
  let rate = 1;
  if (clip && clip.media_id === state.previewMediaId) {
    const col = clip.color || {};
    const b = Number(col.brightness) || 0;
    const c = Number.isFinite(Number(col.contrast)) && col.contrast !== null && col.contrast !== undefined ? Number(col.contrast) : 1;
    const s = Number.isFinite(Number(col.saturation)) && col.saturation !== null && col.saturation !== undefined ? Number(col.saturation) : 1;
    filter = "brightness(" + clamp(1 + b, 0.2, 3).toFixed(3) + ") contrast(" + clamp(c, 0.2, 3).toFixed(3) + ") saturate(" + clamp(s, 0, 3).toFixed(3) + ")";
    rate = clamp(Number(clip.speed) || 1, 0.25, 4);
  }
  v.style.filter = filter;
  try { if (Math.abs(v.playbackRate - rate) > 0.001) v.playbackRate = rate; } catch (e) { /* metadata not ready */ }
}

function loadPreviewMedia(mediaId, atTime) {
  const v = els["preview-video"];
  const media = mediaId ? mediaById(mediaId) : null;
  if (!media || media.kind !== "video") { clearPreviewVideo(); return; }
  if (state.previewMediaId !== mediaId || v.dataset.mediaId !== mediaId) {
    state.previewMediaId = mediaId;
    v.dataset.mediaId = mediaId;
    state.previewPendingSeek = (typeof atTime === "number" && Number.isFinite(atTime)) ? Math.max(0, atTime) : 0;
    els["preview-loading"].hidden = false;
    v.src = mediaFileUrl(state.projectId, mediaId);
    v.load();
  } else if (typeof atTime === "number" && Number.isFinite(atTime)) {
    els["preview-loading"].hidden = true;
    try { v.currentTime = clamp(atTime, 0, Number.isFinite(v.duration) && v.duration > 0 ? v.duration : (Number(media.duration) || atTime)); } catch (e) { /* ignore */ }
  }
  syncPreviewChrome();
  applyPreviewFilter();
}

function clearPreviewVideo() {
  const v = els["preview-video"];
  if (!v) return;
  try { v.pause(); } catch (e) { /* ignore */ }
  v.removeAttribute("src");
  delete v.dataset.mediaId;
  try { v.load(); } catch (e) { /* ignore */ }
  state.previewMediaId = null;
  state.previewPendingSeek = null;
  state.following = false; state.pendingAutoplay = false;
  els["preview-loading"].hidden = true;
  syncPreviewChrome();
  applyPreviewFilter();
}

/* Make sure the preview points at something sensible (selected clip media, else first video). */
function ensurePreviewSource() {
  if (!state.project) return;
  let media = state.previewMediaId ? mediaById(state.previewMediaId) : null;
  if (media && media.kind !== "video") media = null;
  if (!media) {
    const clip = selectedClip();
    if (clip) media = mediaById(clip.media_id);
    if (!media) media = (state.project.media || []).find((m) => m.kind === "video") || null;
    state.previewMediaId = media ? media.id : null;
  }
  if (!state.previewMediaId) {
    if (els["preview-video"].dataset.mediaId) clearPreviewVideo();
    else syncPreviewChrome();
    return;
  }
  const v = els["preview-video"];
  if (v.dataset.mediaId !== state.previewMediaId) {
    const clip = selectedClip();
    const at = clip && clip.media_id === state.previewMediaId ? clip.start : 0;
    loadPreviewMedia(state.previewMediaId, at);
  } else {
    syncPreviewChrome();
    applyPreviewFilter();
  }
}


/* --------------------------------------------------------- timeline ----- */
function renderTimeline(opts = {}) {
  const hasClips = state.clips.length > 0 && state.duration > 0;
  els["timeline-empty"].hidden = hasClips;
  els["timeline-ruler"].hidden = !hasClips;
  els["timeline-meta"].textContent = hasClips ? state.clips.length + " clip" + (state.clips.length === 1 ? "" : "s") + " · " + fmtSpan(state.duration) : "No clips yet";
  renderTimelineRuler();
  renderTimelineClips(opts.fresh === true);
  updatePlayheadUI();
  updateSplitButtons();
}

function renderTimelineRuler() {
  const ruler = els["timeline-ruler"];
  const dur = state.duration;
  if (!(dur > 0)) { ruler.innerHTML = ""; return; }
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
  let step = steps.find((s) => dur / s <= 9);
  if (!step) step = 3600;
  const ticks = [];
  for (let t = 0; t <= dur + 1e-6; t += step) ticks.push(Math.min(t, dur));
  const lastTick = ticks[ticks.length - 1];
  if (lastTick < dur - 1e-6 && dur - lastTick >= step * 0.4) ticks.push(dur);
  let html = "";
  if (step >= 1) {
    for (let t = step / 2; t < dur - 1e-6; t += step) html += '<i class="ruler-minor" style="left:' + ((t / dur) * 100).toFixed(3) + '%"></i>';
  }
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i];
    const isEnd = i === ticks.length - 1 && Math.abs(t - dur) < 1e-6 && t > 0;
    html += '<div class="ruler-tick' + (isEnd ? " is-end" : "") + '" style="left:' + ((t / dur) * 100).toFixed(3) + '%"><span>' + esc(fmtTime(t, step < 1)) + '</span></div>';
  }
  ruler.innerHTML = html;
}

function renderTimelineClips(fresh = false) {
  const wrap = els["timeline-clips"];
  const dur = state.duration;
  if (!state.clips.length || !(dur > 0)) { wrap.innerHTML = ""; wrap.classList.remove("is-fresh"); return; }
  wrap.innerHTML = state.clips.map((c, i) => {
    const range = state.timelineRanges[i];
    const media = mediaById(c.media_id);
    const left = (range.start / dur) * 100;
    const width = ((range.end - range.start) / dur) * 100;
    const selected = c.id === state.selectedClipId;
    const name = media ? media.name : "Missing media";
    let meta = fmtTime(range.start, true) + "–" + fmtTime(range.end, true) + " · " + fmtSpan(range.end - range.start);
    if (Math.abs((Number(c.speed) || 1) - 1) > 0.001) meta += " · " + fmtSpeed(c.speed);
    if (c.transition_in && c.transition_in.type === "fade") meta += " · fade";
    const aria = "Clip " + (i + 1) + " of " + state.clips.length + ": " + name + ". " + fmtSpan(range.end - range.start) + " on the timeline. " + (selected ? "Selected. " : "") + "Press Enter to select.";
    return '<button type="button" class="clip-block ' + toneClass(c.media_id) + (selected ? " is-selected" : "") + '" data-clip-id="' + esc(c.id) + '" style="left: calc(' + left.toFixed(4) + '% + 1.5px); width: max(8px, calc(' + width.toFixed(4) + '% - 3px));" aria-pressed="' + (selected ? "true" : "false") + '" aria-label="' + esc(aria) + '" title="' + esc(name + " — " + meta) + '"><span class="clip-grip" aria-hidden="true"></span><span class="clip-index" aria-hidden="true">' + (i + 1) + '</span><span class="clip-body"><span class="clip-name">' + esc(name) + '</span><span class="clip-meta">' + esc(meta) + '</span></span></button>';
  }).join("");
  if (fresh) {
    wrap.classList.remove("is-fresh");
    void wrap.offsetWidth;
    wrap.classList.add("is-fresh");
    if (state.clipAnimTimer) clearTimeout(state.clipAnimTimer);
    state.clipAnimTimer = setTimeout(() => { wrap.classList.remove("is-fresh"); state.clipAnimTimer = null; }, 500);
  }
}

function updatePlayheadUI() {
  const hasClips = state.clips.length > 0 && state.duration > 0;
  const ph = els["timeline-playhead"];
  if (ph) {
    ph.hidden = !hasClips;
    if (hasClips) {
      const pct = clamp(state.playhead / state.duration, 0, 1) * 100;
      ph.style.left = pct.toFixed(4) + "%";
      els["playhead-bubble"].textContent = fmtTime(state.playhead, true);
    }
  }
  els["timeline-clock"].textContent = fmtTime(state.playhead, true) + " / " + fmtTime(state.duration, true);
  updateSplitButtons();
}

function updateSplitButtons() {
  const canSplit = !!splitTargetAtPlayhead();
  if (els["tl-split-btn"]) {
    els["tl-split-btn"].disabled = !!state.busy || !canSplit;
    els["tl-split-btn"].title = canSplit ? "Split the clip under the playhead (S)" : "Move the playhead inside a clip, away from its edges, to split";
  }
  if (els["clip-split"]) els["clip-split"].disabled = !!state.busy || !state.selectedClipId || !canSplit;
}

/* --------------------------------------------------------- inspector ---- */
function isDefaultGrade(col) {
  if (!col) return true;
  return Math.abs((Number(col.brightness) || 0)) < 1e-6 && Math.abs((Number(col.contrast) || 1) - 1) < 1e-6 && Math.abs((col.saturation == null ? 1 : Number(col.saturation)) - 1) < 1e-6;
}
function detectPreset(col) {
  const presets = (state.meta && state.meta.color_presets) || [];
  const b = Number(col.brightness) || 0;
  const c = col.contrast == null ? 1 : Number(col.contrast);
  const s = col.saturation == null ? 1 : Number(col.saturation);
  for (const p of presets) {
    if (Math.abs(b - Number(p.brightness)) < 0.006 && Math.abs(c - Number(p.contrast)) < 0.006 && Math.abs(s - Number(p.saturation)) < 0.006) return p.id;
  }
  return "custom";
}
function buildPresetOptions() {
  const presets = (state.meta && state.meta.color_presets) || [];
  els["clip-preset"].innerHTML = presets.map((p) => '<option value="' + esc(p.id) + '">' + esc(presetLabel(p.id)) + '</option>').join("") + '<option value="custom">Custom mix</option>';
}

function syncInspector(opts = {}) {
  const force = opts.force === true;
  const p = state.project;
  if (!p) return;
  const busy = !!state.busy;
  const setVal = (el, val) => { if (!el) return; if (force || document.activeElement !== el) el.value = val; };

  for (const b of $$("[data-aspect]", els["aspect-group"])) { b.setAttribute("aria-pressed", String(b.dataset.aspect === p.aspect)); b.disabled = busy; }
  for (const b of $$("[data-fit]", els["fit-group"])) { b.setAttribute("aria-pressed", String(b.dataset.fit === p.fit)); b.disabled = busy; }
  els["fit-hint"].textContent = FIT_HINTS[p.fit] || FIT_HINTS.auto;
  const caps = p.captions || { enabled: false, style: "plain" };
  els["captions-enabled"].checked = !!caps.enabled; els["captions-enabled"].disabled = busy;
  setVal(els["caption-style"], caps.style === "bold" ? "bold" : "plain");
  els["caption-style"].disabled = busy || !caps.enabled;
  els["captions-hint"].textContent = caps.enabled ? "Burned in with the " + (caps.style === "bold" ? "bold" : "plain") + " style." : "Burn word-timed captions into the video.";
  const ro = p.resolved_output || {};
  els["output-res"].textContent = ro.width ? ro.width + "×" + ro.height + " · " + (Math.round((Number(ro.fps) || 0) * 100) / 100) + " fps" : "—";

  const clip = selectedClip();
  const idx = selectedClipIndex();
  els["clip-empty"].hidden = !!clip;
  els["clip-form"].hidden = !clip;
  els["clip-index-note"].textContent = clip ? "Clip " + (idx + 1) + " of " + state.clips.length : "";
  if (!clip) return;
  const media = mediaById(clip.media_id);
  els["clip-summary-name"].textContent = media ? media.name : "Missing media";
  els["clip-summary-dot"].className = "clip-summary-dot " + toneClass(clip.media_id);
  els["clip-summary-meta"].textContent = media ? "source " + fmtTime(media.duration, true) + " · " + (media.width || 0) + "×" + (media.height || 0) : "Media file not found";
  const maxEnd = media ? Math.max(0, Number(media.duration) || 0) : 0;
  els["clip-start"].max = String(maxEnd); els["clip-end"].max = String(maxEnd);
  setVal(els["clip-start"], String(round(clip.start, 3)));
  setVal(els["clip-end"], String(round(clip.end, 3)));
  els["clip-start"].disabled = busy; els["clip-end"].disabled = busy;
  const speed = Number(clip.speed) || 1;
  const srcLen = Math.max(0, clip.end - clip.start);
  const outDur = srcLen / speed;
  els["clip-range-hint"].textContent = "Source " + fmtTime(clip.start, true) + " → " + fmtTime(clip.end, true) + " · " + fmtSpan(srcLen) + " of footage → " + fmtSpan(outDur) + " on the timeline.";
  setVal(els["clip-speed-range"], String(speed)); setVal(els["clip-speed"], String(round(speed, 3)));
  els["clip-speed-range"].disabled = busy; els["clip-speed"].disabled = busy;
  els["clip-speed-value"].textContent = speed.toFixed(2) + "×";
  els["clip-speed-hint"].textContent = "A " + fmtSpan(srcLen) + " clip at " + fmtSpeed(speed) + " plays for " + fmtSpan(outDur) + ".";
  const volNum = (clip.volume === null || clip.volume === undefined || !Number.isFinite(Number(clip.volume))) ? 1 : Number(clip.volume);
  const volPct = Math.round(clamp(volNum, 0, 2) * 100);
  setVal(els["clip-volume-range"], String(volPct)); els["clip-volume-range"].disabled = busy; els["clip-volume-value"].textContent = volPct + "%";
  const col = clip.color || { preset: "none", brightness: 0, contrast: 1, saturation: 1 };
  const knownIds = ((state.meta && state.meta.color_presets) || []).map((x) => x.id);
  let presetNow = col.preset || "none";
  if (presetNow !== "custom" && !knownIds.includes(presetNow)) presetNow = detectPreset(col);
  if (!knownIds.includes(presetNow) && presetNow !== "custom") presetNow = "none";
  setVal(els["clip-preset"], presetNow); els["clip-preset"].disabled = busy;
  const b = Number(col.brightness) || 0;
  const c = col.contrast == null ? 1 : Number(col.contrast);
  const s = col.saturation == null ? 1 : Number(col.saturation);
  setVal(els["clip-brightness"], String(b)); els["clip-brightness"].disabled = busy; els["clip-brightness-value"].textContent = b.toFixed(2);
  setVal(els["clip-contrast"], String(c)); els["clip-contrast"].disabled = busy; els["clip-contrast-value"].textContent = c.toFixed(2);
  setVal(els["clip-saturation"], String(s)); els["clip-saturation"].disabled = busy; els["clip-saturation-value"].textContent = s.toFixed(2);
  els["clip-grade-reset"].disabled = busy || (isDefaultGrade(col) && (presetNow === "none" || presetNow === "custom"));
  const tr = clip.transition_in || { type: "none", duration: 0.4 };
  const trType = tr.type === "fade" ? "fade" : "none";
  setVal(els["clip-transition"], trType); els["clip-transition"].disabled = busy;
  const td = clamp(Number(tr.duration) || 0.4, 0.05, 3);
  setVal(els["clip-transition-duration"], String(td)); els["clip-transition-duration"].disabled = busy || trType !== "fade";
  els["clip-transition-duration-value"].textContent = td.toFixed(2) + "s";
  els["clip-fade-head"].style.opacity = trType === "fade" ? "1" : ".55";
  els["clip-split"].disabled = busy || !splitTargetAtPlayhead();
  els["clip-move-left"].disabled = busy || idx <= 0;
  els["clip-move-right"].disabled = busy || idx >= state.clips.length - 1;
  els["clip-duplicate"].disabled = busy;
  els["clip-delete"].disabled = busy;
}


/* ---------------------------------------------------- preview playback --- */
function followClipInfo() {
  if (!state.clips.length) return null;
  let idx = state.selectedClipId ? selectedClipIndex() : -1;
  if (idx < 0) idx = clipAtTimeIndex(state.playhead);
  if (idx < 0) return null;
  const clip = state.clips[idx];
  if (!clip || clip.media_id !== state.previewMediaId) return null;
  return { idx, clip, range: state.timelineRanges[idx] };
}

function onVideoLoadedMetadata() {
  const v = els["preview-video"];
  if (state.previewPendingSeek != null) {
    const target = state.previewPendingSeek;
    state.previewPendingSeek = null;
    try { v.currentTime = clamp(target, 0, Number.isFinite(v.duration) && v.duration > 0 ? v.duration : target); } catch (e) { /* ignore */ }
  }
  els["preview-loading"].hidden = true;
  updatePreviewTime();
  if (state.pendingAutoplay) {
    state.pendingAutoplay = false;
    v.play().catch(() => { state.following = false; updatePlayheadUI(); });
  }
}

function onVideoPlay() {
  const v = els["preview-video"];
  const info = followClipInfo();
  if (!info) { state.following = false; return; }
  const { idx, clip, range } = info;
  const speed = Number(clip.speed) || 1;
  const ct = Number(v.currentTime) || 0;
  let target = null;
  if (ct < clip.start - 0.06 || ct >= clip.end - 0.02) {
    if (state.playhead >= range.start - 0.001 && state.playhead < range.end - 0.001) target = clip.start + (state.playhead - range.start) * speed;
    else target = clip.start;
  }
  if (target != null) { try { v.currentTime = clamp(target, clip.start, Math.max(clip.start, clip.end - 0.02)); } catch (e) { /* ignore */ } }
  state.following = true; state.followIndex = idx; state.pendingAutoplay = false;
  if (state.selectedClipId !== clip.id) state.selectedClipId = clip.id;
  state.previewMediaId = clip.media_id;
  if (state.playhead < range.start - 0.001 || state.playhead >= range.end - 0.001) {
    const local = clamp(((Number(v.currentTime) || clip.start) - clip.start) / speed, 0, range.end - range.start);
    state.playhead = clamp(range.start + local, range.start, range.end);
  }
  renderTimelineClips(); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI();
}

function onVideoPause() {
  if (state.pendingAutoplay) return;
  state.following = false;
}

function advancePlayback(fromIdx) {
  const v = els["preview-video"];
  const nextIdx = fromIdx + 1;
  if (nextIdx >= state.clips.length) {
    state.following = false; state.pendingAutoplay = false; state.followIndex = -1;
    try { v.pause(); } catch (e) { /* ignore */ }
    state.playhead = state.duration;
    updatePlayheadUI();
    return;
  }
  const clip = state.clips[nextIdx];
  const range = state.timelineRanges[nextIdx];
  const sameMedia = state.previewMediaId === clip.media_id;
  state.selectedClipId = clip.id;
  state.previewMediaId = clip.media_id;
  state.followIndex = nextIdx;
  state.following = true;
  state.playhead = range.start;
  if (sameMedia) {
    state.pendingAutoplay = false;
    try { v.currentTime = clip.start; } catch (e) { /* ignore */ }
  } else {
    state.pendingAutoplay = true;
    loadPreviewMedia(clip.media_id, clip.start);
  }
  renderTimelineClips(); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI();
}

function onVideoTimeUpdate() {
  const v = els["preview-video"];
  updatePreviewTime();
  if (!state.following) return;
  const idx = state.followIndex;
  const clip = state.clips[idx];
  const range = state.timelineRanges[idx];
  if (!clip || !range || clip.media_id !== state.previewMediaId) { state.following = false; return; }
  const ct = Number(v.currentTime) || 0;
  if (ct < clip.start - 0.3 || ct > clip.end + 0.3) { state.following = false; return; }
  if (ct >= clip.end - 0.035) { advancePlayback(idx); return; }
  const local = clamp((ct - clip.start) / (Number(clip.speed) || 1), 0, range.end - range.start);
  state.playhead = clamp(range.start + local, 0, state.duration);
  updatePlayheadUI();
}

function onVideoEnded() {
  if (state.following) advancePlayback(state.followIndex);
  else { state.pendingAutoplay = false; updatePreviewTime(); }
}

function onVideoSeeked() {
  els["preview-loading"].hidden = true;
  updatePreviewTime();
  if (state.following || state.pendingAutoplay) return;
  const c = selectedClip();
  if (!c || c.media_id !== state.previewMediaId) return;
  const v = els["preview-video"];
  const ct = Number(v.currentTime);
  if (!Number.isFinite(ct)) return;
  if (ct >= c.start - 0.05 && ct <= c.end + 0.05) {
    const i = selectedClipIndex();
    const range = state.timelineRanges[i];
    if (!range) return;
    const local = clamp((ct - c.start) / (Number(c.speed) || 1), 0, range.end - range.start);
    const target = clamp(range.start + local, range.start, range.end);
    if (Math.abs(target - state.playhead) > 0.02) { state.playhead = target; updatePlayheadUI(); }
  }
}

function onVideoError() {
  const v = els["preview-video"];
  els["preview-loading"].hidden = true;
  const id = state.previewMediaId || v.dataset.mediaId;
  if (!id) return;
  const key = state.projectId + "|" + id;
  if (state.previewErrorShownFor === key) return;
  state.previewErrorShownFor = key;
  const media = mediaById(id);
  showToast({ type: "error", title: "Couldn’t load that video for preview", message: "“" + (media ? media.name : "This file") + "” may be missing on disk or in a format this browser can’t play. The server-side FFmpeg render can still use it." });
}

function togglePreviewPlayback() {
  const v = els["preview-video"];
  if (!state.previewMediaId) return;
  if (v.paused) v.play().catch(() => {});
  else v.pause();
}

/* -------------------------------------------------- selecting & seeking -- */
function selectClip(id, opts = {}) {
  const idx = state.clips.findIndex((c) => c.id === id);
  if (idx < 0) return;
  const clip = state.clips[idx];
  const range = state.timelineRanges[idx];
  const v = els["preview-video"];
  state.following = false; state.pendingAutoplay = false;
  try { v.pause(); } catch (e) { /* ignore */ }
  state.selectedClipId = id;
  state.previewMediaId = clip.media_id;
  state.playhead = opts.playhead != null ? clamp(opts.playhead, 0, state.duration) : range.start;
  const sourceT = opts.sourceTime != null ? opts.sourceTime : clip.start;
  loadPreviewMedia(clip.media_id, clamp(sourceT, clip.start, clip.end));
  renderTimelineClips(); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI();
}

function selectMediaById(id) {
  const m = mediaById(id);
  if (!m) return;
  if (m.kind !== "video") {
    showToast({ type: "info", title: "Preview is for videos", message: "This file is a " + (m.kind || "non-video") + " asset. In v0.1 only video can be previewed and placed on the timeline." });
    return;
  }
  const v = els["preview-video"];
  state.following = false; state.pendingAutoplay = false;
  try { v.pause(); } catch (e) { /* ignore */ }
  state.selectedClipId = null;
  state.previewMediaId = m.id;
  state.playhead = 0;
  loadPreviewMedia(m.id, 0);
  renderTimelineClips(); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); updateSplitButtons();
}

/* Move the playhead (and preview) to an output-timeline time. */
function seekTimeline(t) {
  if (!state.clips.length || !(state.duration > 0)) return;
  const tt = clamp(t, 0, state.duration);
  state.playhead = tt;
  state.following = false; state.pendingAutoplay = false;
  const loc = clipAtTime(tt);
  if (loc) {
    const clip = state.clips[loc.index];
    const range = state.timelineRanges[loc.index];
    const changed = state.selectedClipId !== clip.id;
    state.selectedClipId = clip.id;
    state.previewMediaId = clip.media_id;
    const speed = Number(clip.speed) || 1;
    const srcT = clamp(clip.start + loc.local * speed, clip.start, clip.end);
    loadPreviewMedia(clip.media_id, srcT);
    if (changed) { renderTimelineClips(); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); }
  }
  updatePlayheadUI();
}

const scrub = { active: false, pointerId: null, raf: null, pendingT: null };
function timelineTimeFromEvent(e) {
  const track = els["timeline-track"];
  const rect = track.getBoundingClientRect();
  if (!(rect.width > 0)) return 0;
  const x = clamp(e.clientX - rect.left, 0, rect.width);
  return (x / rect.width) * state.duration;
}
function startScrub(e) {
  if (e.button !== undefined && e.button !== 0) return;
  if (!state.duration || !state.clips.length) return;
  const target = e.target;
  if (target && target.closest && (target.closest(".clip-block") || target.closest("#timeline-empty"))) return;
  scrub.active = true; scrub.pointerId = e.pointerId; scrub.pendingT = null;
  try { els["timeline-canvas"].setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  document.body.classList.add("is-scrubbing");
  try { els["preview-video"].pause(); } catch (err) { /* ignore */ }
  seekTimeline(timelineTimeFromEvent(e));
  e.preventDefault();
}
function moveScrub(e) {
  if (!scrub.active || e.pointerId !== scrub.pointerId) return;
  const t = timelineTimeFromEvent(e);
  scrub.pendingT = t;
  if (scrub.raf != null) return;
  scrub.raf = requestAnimationFrame(() => { scrub.raf = null; if (scrub.active && scrub.pendingT != null) seekTimeline(scrub.pendingT); });
}
function endScrub(e) {
  if (!scrub.active) return;
  scrub.active = false;
  if (scrub.raf != null) { cancelAnimationFrame(scrub.raf); scrub.raf = null; }
  scrub.pointerId = null; scrub.pendingT = null;
  document.body.classList.remove("is-scrubbing");
  try { els["timeline-canvas"].releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
}

/* ----------------------------------------------------- clip operations --- */
function toastSplitHint() {
  if (!state.clips.length) showToast({ type: "info", title: "Nothing to split yet", message: "Add a clip to the timeline first." });
  else showToast({ type: "info", title: "Move the playhead a little", message: "Put the playhead inside a clip, away from its edges, then split." });
}

function splitAtPlayhead() {
  if (state.busy) return;
  const target = splitTargetAtPlayhead();
  if (!target) { toastSplitHint(); return; }
  const { clip, index, sourceTime } = target;
  const v = els["preview-video"];
  state.following = false; state.pendingAutoplay = false;
  try { v.pause(); } catch (e) { /* ignore */ }
  const right = deepClone(clip);
  right.id = uid("c");
  right.start = round(sourceTime, 3);
  right.transition_in = { type: "none", duration: 0.4 };
  clip.end = round(sourceTime, 3);
  state.clips.splice(index + 1, 0, right);
  state.selectedClipId = right.id;
  state.previewMediaId = right.media_id;
  recomputeTimeline();
  state.playhead = state.timelineRanges[index + 1].start;
  loadPreviewMedia(right.media_id, right.start);
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); refreshGuideIfNeeded();
  clipsChanged(120);
  showToast({ type: "info", title: "Snip — clip split in two", message: "Split at " + fmtTime(sourceTime, true) + " of the source. The new second half is selected." });
}

function moveSelectedClip(dir) {
  if (state.busy) return;
  const idx = selectedClipIndex();
  if (idx < 0) return;
  const ni = idx + dir;
  if (ni < 0 || ni >= state.clips.length) return;
  state.following = false; state.pendingAutoplay = false;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  const moved = state.clips[idx];
  state.clips.splice(idx, 1);
  state.clips.splice(ni, 0, moved);
  recomputeTimeline();
  state.selectedClipId = moved.id; state.previewMediaId = moved.media_id;
  state.playhead = state.timelineRanges[ni].start;
  loadPreviewMedia(moved.media_id, moved.start);
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); refreshGuideIfNeeded();
  clipsChanged(120);
}

function duplicateSelectedClip() {
  if (state.busy) return;
  const idx = selectedClipIndex();
  if (idx < 0) return;
  state.following = false; state.pendingAutoplay = false;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  const copy = deepClone(state.clips[idx]);
  copy.id = uid("c");
  state.clips.splice(idx + 1, 0, copy);
  recomputeTimeline();
  state.selectedClipId = copy.id; state.previewMediaId = copy.media_id;
  state.playhead = state.timelineRanges[idx + 1].start;
  loadPreviewMedia(copy.media_id, copy.start);
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); refreshGuideIfNeeded();
  clipsChanged(120);
  showToast({ type: "info", title: "Clip duplicated", message: "A copy now sits right after the original." });
}

function refreshGuideIfNeeded() {
  if (!getVisiblePlan() && !(state.busy && BUSY_PROGRESS[state.busy.kind])) renderPlanArea();
}

function undoDeleteClip(snapshotClips, deletedId, pid, revAfterDelete) {
  if (state.busy) { showToast({ type: "info", title: "Mochi is busy", message: "Try undoing again in a moment." }); return; }
  if (state.projectId !== pid || state.clipsRev !== revAfterDelete) {
    showToast({ type: "info", title: "Too late to undo", message: "The timeline changed since that delete." });
    return;
  }
  state.clips = snapshotClips;
  recomputeTimeline();
  state.selectedClipId = deletedId;
  const idx = selectedClipIndex();
  const clip = selectedClip();
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  state.following = false; state.pendingAutoplay = false;
  if (clip && idx >= 0) { state.previewMediaId = clip.media_id; state.playhead = state.timelineRanges[idx].start; loadPreviewMedia(clip.media_id, clip.start); }
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); refreshGuideIfNeeded();
  clipsChanged(60);
  showToast({ type: "success", title: "Clip restored", message: "It’s back where it was on the timeline." });
}

function deleteSelectedClip() {
  if (state.busy) return;
  const idx = selectedClipIndex();
  if (idx < 0) return;
  const pid = state.projectId;
  const deleted = state.clips[idx];
  const media = mediaById(deleted.media_id);
  const name = media ? media.name : "The clip";
  const snapshot = deepClone(state.clips);
  state.following = false; state.pendingAutoplay = false;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  state.clips.splice(idx, 1);
  recomputeTimeline();
  if (state.clips.length) {
    const ni = Math.min(idx, state.clips.length - 1);
    const next = state.clips[ni];
    state.selectedClipId = next.id; state.previewMediaId = next.media_id;
    state.playhead = state.timelineRanges[ni].start;
    loadPreviewMedia(next.media_id, next.start);
    state.selectedClipId = next.id;
  } else {
    state.selectedClipId = null; state.playhead = 0;
    const remaining = state.previewMediaId ? mediaById(state.previewMediaId) : null;
    if (!remaining || remaining.kind !== "video") state.previewMediaId = null;
  }
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); syncAskChrome(); refreshGuideIfNeeded();
  if (!state.previewMediaId) ensurePreviewSource();
  clipsChanged(100);
  const revAfter = state.clipsRev;
  showToast({ type: "info", title: "Clip removed", message: "“" + name + "” is off the timeline.", actionLabel: "Undo", onAction: () => undoDeleteClip(snapshot, deleted.id, pid, revAfter), duration: 10000 });
}


function addClipFromMedia(mediaId) {
  if (state.busy) return;
  const m = mediaById(mediaId);
  if (!m) return;
  if (m.kind !== "video") { showToast({ type: "info", title: "Video only, for now", message: "v0.1 can put video clips on the timeline." }); return; }
  const dur = Number(m.duration) || 0;
  if (dur <= 0.05) { showToast({ type: "error", title: "This video has no readable duration", message: "Try a different file — FFprobe couldn’t measure “" + m.name + "”." }); return; }
  state.following = false; state.pendingAutoplay = false;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  const clip = { id: uid("c"), media_id: m.id, start: 0, end: round(dur, 3), speed: 1, volume: 1, color: { preset: "none", brightness: 0, contrast: 1, saturation: 1 }, transition_in: { type: "none", duration: 0.4 } };
  state.clips.push(clip);
  recomputeTimeline();
  const idx = state.clips.length - 1;
  state.selectedClipId = clip.id; state.previewMediaId = clip.media_id; state.playhead = state.timelineRanges[idx].start;
  loadPreviewMedia(clip.media_id, clip.start);
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); syncAskChrome(); refreshGuideIfNeeded(); renderSidebar();
  clipsChanged(120);
}

function setClipSpeed(raw, fromRange) {
  const c = selectedClip();
  if (!c || state.busy) return;
  let n = Number(raw);
  if (!Number.isFinite(n)) n = 1;
  if (n < 0.25 || n > 4) showToast({ type: "info", title: "Speed stays between 0.25× and 4×", message: "That’s the range FFmpeg’s audio time-stretch stays natural in." });
  const v = round(clamp(n, 0.25, 4), 3);
  if (Math.abs(v - (Number(c.speed) || 1)) < 1e-9) { if (!fromRange) syncInspector({ force: true }); return; }
  c.speed = v;
  recomputeTimeline();
  applyPreviewFilter();
  syncInspector({ force: !fromRange });
  renderTimelineClips(); updatePlayheadUI();
  clipsChanged(650);
}

function commitClipRange(which) {
  const c = selectedClip();
  if (!c || state.busy) return;
  const media = mediaById(c.media_id);
  const maxEnd = media ? Math.max(0, Number(media.duration) || 0) : 0;
  const input = which === "start" ? els["clip-start"] : els["clip-end"];
  const raw = parseFloat(input.value);
  if (!Number.isFinite(raw)) { showToast({ type: "error", title: "That’s not a number", message: "Use seconds, e.g. 4.5." }); syncInspector({ force: true }); return; }
  const MIN_GAP = 0.06;
  const oldStart = c.start, oldEnd = c.end;
  let msg = "";
  if (which === "start") {
    let v = raw;
    if (raw < 0) { v = 0; msg = "Start can’t be before 0s."; }
    if (v > c.end - MIN_GAP) { v = c.end - MIN_GAP; if (v < 0) v = 0; msg = "Start moved to " + fmtTime(v, true) + " — a clip needs a little room after it starts."; }
    c.start = round(clamp(v, 0, Math.max(0, c.end - 0.05)), 3);
  } else {
    let v = raw;
    if (raw > maxEnd) { v = maxEnd; msg = "End trimmed to the end of the video (" + fmtTime(maxEnd, true) + ")."; }
    if (v < c.start + MIN_GAP) { v = Math.min(maxEnd, c.start + MIN_GAP); msg = "End moved to " + fmtTime(v, true) + " — a clip needs at least a sliver of footage."; }
    c.end = round(clamp(v, c.start + 0.05, Math.max(maxEnd, c.start + 0.05)), 3);
  }
  if (msg) showToast({ type: "info", title: "Trim adjusted", message: msg });
  if (c.end - c.start < 0.05) { c.start = oldStart; c.end = oldEnd; syncInspector({ force: true }); return; }
  if (c.start === oldStart && c.end === oldEnd) { syncInspector({ force: true }); return; }
  recomputeTimeline();
  state.following = false; state.pendingAutoplay = false;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  const idx = state.clips.indexOf(c);
  if (idx >= 0) state.playhead = state.timelineRanges[idx].start;
  loadPreviewMedia(c.media_id, c.start);
  renderTimelineClips(); syncInspector({ force: true }); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI();
  clipsChanged(500);
}

function setClipTone(key, raw) {
  const c = selectedClip();
  if (!c || state.busy) return;
  const v0 = parseFloat(raw);
  if (!Number.isFinite(v0)) return;
  const bounds = { brightness: [-0.5, 0.5], contrast: [0.5, 2], saturation: [0, 2] };
  const boundsForKey = bounds[key] || [0, 1];
  if (!c.color) c.color = { preset: "none", brightness: 0, contrast: 1, saturation: 1 };
  c.color[key] = round(clamp(v0, boundsForKey[0], boundsForKey[1]), 3);
  c.color.preset = detectPreset(c.color);
  syncInspector();
  applyPreviewFilter();
  clipsChanged(650);
}

function applyPresetToClip(value) {
  const c = selectedClip();
  if (!c || state.busy) return;
  if (!c.color) c.color = { preset: "none", brightness: 0, contrast: 1, saturation: 1 };
  c.color.preset = value;
  if (value !== "custom") {
    const p = ((state.meta && state.meta.color_presets) || []).find((x) => x.id === value);
    if (p) { c.color.brightness = Number(p.brightness) || 0; c.color.contrast = Number(p.contrast) || 1; c.color.saturation = p.saturation == null ? 1 : Number(p.saturation); }
  }
  syncInspector({ force: true });
  applyPreviewFilter();
  clipsChanged(500);
}

function resetClipGrade() {
  const c = selectedClip();
  if (!c || state.busy) return;
  c.color = { preset: "none", brightness: 0, contrast: 1, saturation: 1 };
  syncInspector({ force: true });
  applyPreviewFilter();
  clipsChanged(500);
}

function setClipVolume(rawPct) {
  const c = selectedClip();
  if (!c || state.busy) return;
  const pct = Number(rawPct);
  if (!Number.isFinite(pct)) return;
  c.volume = round(clamp(pct / 100, 0, 2), 3);
  syncInspector();
  clipsChanged(650);
}

function setTransitionType(value) {
  const c = selectedClip();
  if (!c || state.busy) return;
  if (!c.transition_in) c.transition_in = { type: "none", duration: 0.4 };
  c.transition_in.type = value === "fade" ? "fade" : "none";
  if (c.transition_in.type === "fade" && !(Number(c.transition_in.duration) > 0)) c.transition_in.duration = 0.4;
  syncInspector({ force: true });
  renderTimelineClips();
  clipsChanged(500);
}

function setFadeDuration(raw) {
  const c = selectedClip();
  if (!c || state.busy) return;
  const v = parseFloat(raw);
  if (!Number.isFinite(v)) return;
  if (!c.transition_in) c.transition_in = { type: "none", duration: 0.4 };
  c.transition_in.duration = round(clamp(v, 0.05, 3), 3);
  syncInspector();
  clipsChanged(650);
}

/* -------------------------------------------------------- media remove --- */
function restoreSelectionAfterRemoval(oldIndex) {
  if (state.selectedClipId) return;
  if (!state.clips.length) { state.selectedClipId = null; return; }
  const i = clamp(oldIndex, 0, state.clips.length - 1);
  const c = state.clips[i];
  state.selectedClipId = c.id; state.previewMediaId = c.media_id; state.playhead = state.timelineRanges[i].start;
  state.following = false; state.pendingAutoplay = false;
  loadPreviewMedia(c.media_id, c.start);
}

async function confirmRemoveMedia(id) {
  if (state.busy) return;
  const m = mediaById(id);
  if (!m) return;
  const clipCount = state.clips.filter((c) => c.media_id === id).length;
  const ok = await confirmDialog({
    title: "Remove “" + m.name + "”?",
    message: "This deletes the imported copy and its transcript from this project" + (clipCount ? ", and removes " + clipCount + " clip(s) from the timeline" : "") + ". The original file in your folder stays untouched.",
    okLabel: "Remove media", cancelLabel: "Keep it", tone: "danger", icon: "trash",
  });
  if (!ok) return;
  const oldIndex = selectedClipIndex();
  const res = await runBusy({ kind: "media" }, async () => {
    const payload = await api("/api/projects/" + encodeURIComponent(state.projectId) + "/media/" + encodeURIComponent(id), { method: "DELETE" });
    adoptServerPayload(payload, { full: true });
    restoreSelectionAfterRemoval(oldIndex);
    await loadTranscriptLines(state.projectId);
    return payload;
  }, { errorTitle: "Couldn’t remove that media" });
  if (res.ok) showToast({ type: "success", title: "Removed “" + m.name + "”", message: clipCount ? clipCount + " clip(s) came off the timeline with it." : "The original file on disk is still safe." });
}

/* ----------------------------------------------------------- uploading --- */
function updateUploadRow(u) {
  const rows = $$(".upload-row");
  let row = null;
  for (const r of rows) { if (Number(r.dataset.uploadId) === Number(u.id)) { row = r; break; } }
  if (!row) return;
  const pct = Math.round(clamp(u.progress, 0, 1) * 100);
  const pctEl = row.querySelector(".upload-pct");
  if (pctEl) pctEl.textContent = pct >= 100 ? "finishing…" : pct + "%";
  const bar = row.querySelector(".upload-bar > span");
  if (bar) bar.style.width = pct + "%";
}

function uploadFileWithProgress(file, projectId, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/projects/" + encodeURIComponent(projectId) + "/media");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) onProgress(clamp(e.loaded / e.total, 0, 1)); };
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText || "null"); } catch (e) { data = null; }
      if (xhr.status >= 200 && xhr.status < 300 && data) { onProgress(1); resolve(data); return; }
      let msg = data && typeof data === "object" ? detailToMessage(data, "") : "";
      if (!msg) msg = xhr.status === 413 ? "That file is larger than the configured upload limit." : "The upload failed (HTTP " + xhr.status + ").";
      reject(new ApiError(msg, xhr.status));
    };
    xhr.onerror = () => reject(new ApiError("The upload couldn’t reach MochiCut. Is the server still running?", 0));
    xhr.ontimeout = () => reject(new ApiError("The upload timed out.", 0));
    const fd = new FormData();
    fd.append("file", file, file.name);
    xhr.send(fd);
  });
}

async function handleFiles(fileList) {
  if (!state.project) return;
  if (state.busy) { showToast({ type: "info", title: "One moment", message: "Finish the current step before adding more files." }); return; }
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const maxMb = Number(state.settings && state.settings.limits && state.settings.limits.max_upload_mb) || 8000;
  const accepted = [];
  for (const f of files) {
    if (!f) continue;
    if (f.size === 0) { showToast({ type: "error", title: "“" + f.name + "” is empty", message: "Pick a video file with something in it." }); continue; }
    if (f.size > maxMb * 1024 * 1024) { showToast({ type: "error", title: "“" + f.name + "” is too big", message: "It’s " + fmtBytes(f.size) + " — the upload limit is " + maxMb + " MB. Raise limits.max_upload_mb in data/config.json to change that." }); continue; }
    accepted.push(f);
  }
  if (!accepted.length) return;
  const pid = state.projectId;
  state.sidebarTab = "media";
  els["sidebar-body"].scrollTop = 0;
  state.uploads = accepted.map((f) => ({ id: ++state.uploadSeq, name: f.name, size: f.size, progress: 0 }));
  renderSidebar();
  const res = await runBusy({ kind: "upload" }, async () => {
    let imported = 0, failed = 0;
    for (let i = 0; i < accepted.length; i++) {
      const file = accepted[i];
      const u = state.uploads.find((x) => x.name === file.name && x.size === file.size);
      if (!u) continue;
      updateUploadRow(u);
      try {
        const data = await uploadFileWithProgress(file, pid, (p) => { u.progress = p; updateUploadRow(u); });
        if (state.projectId !== pid) return { imported, failed };
        state.uploads = state.uploads.filter((x) => x.id !== u.id);
        adoptServerPayload(data.project, { full: true });
        imported++;
      } catch (err) {
        failed++;
        state.uploads = state.uploads.filter((x) => x.id !== u.id);
        renderSidebar();
        showToast({ type: "error", title: "Couldn’t import “" + file.name + "”", message: err && err.message ? err.message : String(err) });
      }
    }
    return { imported, failed };
  }, { errorTitle: "The upload was interrupted" });
  state.uploads = [];
  if (state.sidebarTab === "media" && state.project) renderSidebar();
  if (res.ok && res.result && res.result.imported > 0) {
    const n = res.result.imported;
    showToast({ type: "success", title: "Imported " + n + " file" + (n === 1 ? "" : "s"), message: "Press “Add to timeline” on a video card — or let Mochi pick the cuts." });
    refreshProjectsData();
  }
}


/* ------------------------------------------------ transcribe & planning -- */
async function handleTranscribe() {
  if (!state.project || state.busy) return;
  const vids = (state.project.media || []).filter((m) => m.kind === "video");
  if (!vids.length) { showToast({ type: "info", title: "No videos to transcribe", message: "Add a video in Media first." }); setSidebarTab("media"); return; }
  const missing = vids.filter((m) => !m.has_transcript).length;
  let force = false;
  if (missing === 0) {
    const ok = await confirmDialog({ title: "Transcribe again?", message: "All " + vids.length + " video(s) already have transcripts. Re-running Whisper overwrites them — usually only needed if a transcript looks wrong.", okLabel: "Re-transcribe", cancelLabel: "Cancel", tone: "primary", icon: "mic" });
    if (!ok) return;
    force = true;
  }
  const res = await runBusy({ kind: "transcribe" }, async () => {
    const data = await api("/api/projects/" + encodeURIComponent(state.projectId) + "/transcribe", { method: "POST", body: { force } });
    adoptServerPayload(data.project, { full: true });
    await loadTranscriptLines(state.projectId);
    return data;
  }, { errorTitle: "Transcription didn’t finish" });
  if (!res.ok) return;
  const result = (res.result && res.result.result) || {};
  const done = (result.done || []).length;
  const errs = result.errors || [];
  if (done > 0) showToast({ type: "success", title: "Transcribed " + done + " video" + (done === 1 ? "" : "s") + " locally", message: (errs.length ? errs.length + " had trouble. " : "") + "Ask Mochi what to cut next." });
  else if (errs.length) showToast({ type: "error", title: "Whisper couldn’t transcribe", message: errs.map((e) => (e.name || "Video") + ": " + (e.error || "unknown error")).join("\n") });
  else showToast({ type: "info", title: "Transcripts were already up to date", message: "Nothing needed re-transcribing." });
}

async function handleAskMochi() {
  if (!state.project || state.busy) return;
  const prompt = (els["prompt-input"].value || "").trim();
  if (!prompt) { showToast({ type: "info", title: "Tell Mochi what you want first", message: "Try: “Make a 30-second vertical reel with captions.”" }); try { els["prompt-input"].focus(); } catch (e) { /* ignore */ } return; }
  const vids = (state.project.media || []).filter((m) => m.kind === "video");
  if (!vids.length) { showToast({ type: "info", title: "Add a video first", message: "Mochi needs some footage to cut." }); setSidebarTab("media"); return; }
  if (!vids.some((m) => m.has_transcript)) {
    showToast({ type: "info", title: "Transcribe first", message: "Mochi reads the transcript to pick cuts. Hit Transcribe — Whisper runs locally." });
    if (els["transcribe-btn"] && !els["transcribe-btn"].disabled) { try { els["transcribe-btn"].focus(); } catch (e) { /* ignore */ } }
    return;
  }
  state.promptDrafts[state.projectId] = prompt;
  persistPromptDrafts();
  const res = await runBusy({ kind: "plan" }, async () => {
    const data = await api("/api/projects/" + encodeURIComponent(state.projectId) + "/plan", { method: "POST", body: { prompt } });
    adoptServerPayload(data.project, { full: true });
    await loadTranscriptLines(state.projectId);
    return data;
  }, { errorTitle: "Mochi couldn’t finish that plan" });
  if (!res.ok) return;
  showToast({ type: "success", title: "Plan is ready to review", message: "Check the cuts and the look below. Nothing changes until you apply it.", duration: 5000 });
  requestAnimationFrame(() => { try { els["plan-area"].scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* ignore */ } });
}

function prepareSelectionAfterApply() {
  state.following = false; state.pendingAutoplay = false; state.playhead = 0;
  try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
  if (state.clips.length) {
    const c = state.clips[0];
    state.selectedClipId = c.id;
    state.previewMediaId = c.media_id;
    loadPreviewMedia(c.media_id, c.start);
  } else { state.selectedClipId = null; }
  renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); syncAskChrome();
}

function playMagicCursor(origin) {
  if (!origin) return;
  try {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof Element === "undefined" || !Element.prototype.animate) return;
    const target = document.querySelector("#timeline-clips .clip-block") || document.querySelector("#timeline-panel");
    if (!target) return;
    const tr = target.getBoundingClientRect();
    const x1 = tr.left + Math.min(tr.width * 0.5, 150);
    const y1 = tr.top + Math.min(tr.height * 0.5, 40);
    const el = document.createElement("div");
    el.className = "magic-pointer"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<span class="magic-glow"></span><svg viewBox="0 0 24 24" fill="none" stroke="#3b2d27" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l14 8.2-6.3 1.4L9.6 19 5 3z" fill="#fff8f2"/><path d="M5 3l14 8.2-6.3 1.4"/></svg>';
    document.body.appendChild(el);
    const anim = el.animate([
      { transform: "translate(" + origin.x + "px, " + origin.y + "px) scale(.8)", opacity: 0 },
      { transform: "translate(" + (origin.x + (x1 - origin.x) * 0.5) + "px, " + (Math.min(origin.y, y1) - 44) + "px) scale(1.05)", opacity: 1, offset: 0.45 },
      { transform: "translate(" + x1 + "px, " + y1 + "px) scale(1)", opacity: 1, offset: 0.85 },
      { transform: "translate(" + x1 + "px, " + y1 + "px) scale(.6)", opacity: 0, offset: 1 },
    ], { duration: 1100, easing: "cubic-bezier(.3,.8,.3,1)" });
    anim.onfinish = () => el.remove();
    anim.oncancel = () => el.remove();
    setTimeout(() => { if (el.isConnected) el.remove(); }, 2400);
  } catch (e) { /* purely decorative */ }
}

function undoAppliedPlan(snapshot, plan, pid) {
  if (state.busy) { showToast({ type: "info", title: "Mochi is busy", message: "Try undoing again in a moment." }); return; }
  if (state.projectId !== pid) { showToast({ type: "info", title: "That plan belongs to another project", message: "Switch back to undo it." }); return; }
  runBusy({ kind: "applyundo" }, async () => {
    const payload = await api("/api/projects/" + encodeURIComponent(pid), { method: "PATCH", body: { clips: snapshot.clips, aspect: snapshot.aspect, fit: snapshot.fit, captions: snapshot.captions } });
    if (state.dismissedPlans[pid] === planKey(plan)) { delete state.dismissedPlans[pid]; persistDismissed(); }
    adoptServerPayload(payload, { full: true });
    try { els["preview-video"].pause(); } catch (e) { /* ignore */ }
    state.following = false; state.pendingAutoplay = false; state.playhead = 0;
    if (state.clips.length) {
      let c = state.clips.find((x) => x.id === snapshot.selectedClipId) || state.clips[0];
      const idx = state.clips.indexOf(c);
      if (idx >= 0) { state.selectedClipId = c.id; state.previewMediaId = c.media_id; state.playhead = state.timelineRanges[idx].start; loadPreviewMedia(c.media_id, c.start); }
    } else { state.selectedClipId = null; }
    renderTimeline({ fresh: true }); syncInspector(); syncPreviewChrome(); applyPreviewFilter(); updatePlayheadUI(); refreshGuideIfNeeded();
    return true;
  }, { errorTitle: "Couldn’t undo the plan" }).then((res) => {
    if (res && res.ok) showToast({ type: "success", title: "Undone — your old timeline is back", message: "The plan is still available below if you want another look." });
  });
}

async function handleApplyPlan(originBtn) {
  if (!state.project || state.busy) return;
  const plan = getVisiblePlan();
  if (!plan || !Array.isArray(plan.segments) || !plan.segments.length) { showToast({ type: "info", title: "Nothing to apply", message: "Ask Mochi for a plan first." }); return; }
  let origin = null;
  if (originBtn && originBtn.getBoundingClientRect) { const r = originBtn.getBoundingClientRect(); origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  const snapshot = { clips: deepClone(state.clips), aspect: state.project.aspect, fit: state.project.fit, captions: deepClone(state.project.captions), selectedClipId: state.selectedClipId };
  if (state.clips.length) {
    const ok = await confirmDialog({
      title: "Replace the current timeline?",
      message: "Mochi’s plan will replace your " + state.clips.length + " clip" + (state.clips.length === 1 ? "" : "s") + " with " + plan.segments.length + " new cut" + (plan.segments.length === 1 ? "" : "s") + ", and set the aspect, framing, captions and colour. You can undo right after.",
      okLabel: "Apply plan", cancelLabel: "Keep my timeline", tone: "primary", icon: "sparkles",
    });
    if (!ok) return;
  }
  const pid = state.projectId;
  const res = await runBusy({ kind: "apply" }, async () => {
    const data = await api("/api/projects/" + encodeURIComponent(pid) + "/plan/apply", { method: "POST", body: { plan } });
    state.dismissedPlans[pid] = planKey(plan);
    persistDismissed();
    adoptServerPayload(data.project, { full: true });
    prepareSelectionAfterApply();
    return data;
  }, { errorTitle: "Couldn’t apply the plan" });
  if (!res.ok) return;
  const applied = (res.result && res.result.applied) || {};
  playMagicCursor(origin);
  showToast({
    type: "success",
    title: "Plan applied — your timeline is ready",
    message: (applied.clips || state.clips.length) + " clip" + ((applied.clips || state.clips.length) === 1 ? "" : "s") + " · " + fmtSpan(applied.duration || state.duration) + " · " + aspectLabel(applied.aspect || state.project.aspect) + (applied.captions ? " · captions on" : "") + ". Press play to preview, or export when happy.",
    actionLabel: "Undo",
    onAction: () => undoAppliedPlan(snapshot, plan, pid),
    duration: 12000,
  });
}

function discardPlan() {
  if (!state.project || state.busy) return;
  const plan = getVisiblePlan();
  if (!plan) return;
  state.dismissedPlans[state.projectId] = planKey(plan);
  persistDismissed();
  renderPlanArea();
  showToast({ type: "info", title: "Plan hidden", message: "Your timeline is untouched. Bring the plan back from the guide below whenever you like." });
}

function showLastPlan() {
  if (!state.project || state.busy) return;
  if (!state.project.last_plan) return;
  delete state.dismissedPlans[state.projectId];
  persistDismissed();
  renderPlanArea();
  requestAnimationFrame(() => { try { els["plan-area"].scrollIntoView({ behavior: "smooth", block: "nearest" }); } catch (e) { /* ignore */ } });
}

function handleGuideAction(action) {
  if (state.busy) return;
  if (action === "media") { setSidebarTab("media", { focusDropzone: true }); return; }
  if (action === "transcribe") { handleTranscribe(); return; }
  if (action === "plan") { try { els["prompt-input"].focus(); els["prompt-input"].select(); } catch (e) { /* ignore */ } return; }
  if (action === "apply") {
    if (getVisiblePlan()) { requestAnimationFrame(() => { try { els["plan-area"].scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* ignore */ } }); }
    else if (state.project && state.project.last_plan) showLastPlan();
    return;
  }
  if (action === "export") { handleExport(); return; }
}

/* --------------------------------------------------------------- export -- */
async function handleExport() {
  if (!state.project || state.busy) return;
  if (!state.clips.length) { showToast({ type: "info", title: "Add a clip to the timeline first", message: "Mochi can only export what is on the timeline." }); return; }
  const res = await runBusy({ kind: "export" }, async () => {
    const data = await api("/api/projects/" + encodeURIComponent(state.projectId) + "/export", { method: "POST" });
    adoptServerPayload(data.project, { full: true });
    return data;
  }, { errorTitle: "Export failed" });
  if (!res.ok) return;
  const exp = (res.result && res.result.export) || {};
  const proj = (res.result && res.result.project) || state.project;
  const rec = (proj.exports || []).find((e) => e.filename === exp.filename) || null;
  const url = (rec && rec.url) || ("/api/projects/" + encodeURIComponent(state.projectId) + "/exports/" + encodeURIComponent(exp.filename || "export.mp4"));
  openExportModal(Object.assign({}, exp, { url }), proj);
}

function openExportModal(rec, proj) {
  if (!rec || !rec.url) return;
  state.exportRecord = rec;
  els["export-video"].src = rec.url;
  els["export-download-link"].href = rec.url;
  els["export-download-link"].setAttribute("download", rec.filename || "mochicut-export.mp4");
  const facts = [
    { icon: "film", text: rec.filename || "export.mp4" },
    { icon: "clock", text: fmtSpan(rec.duration || 0) },
    { icon: "sliders", text: (rec.width || 0) + "×" + (rec.height || 0) },
    { icon: "download", text: fmtBytes(rec.bytes) },
  ];
  els["export-facts"].innerHTML = facts.map((f) => '<span class="fact"><svg class="icon" aria-hidden="true"><use href="#i-' + f.icon + '"></use></svg>' + esc(f.text) + '</span>').join("");
  const all = (proj && proj.exports ? proj.exports.slice().reverse() : []);
  els["export-history"].hidden = all.length < 2;
  if (all.length >= 2) {
    els["export-history-list"].innerHTML = all.map((e) => {
      const url = exportUrlFor(state.projectId, e);
      return '<li><a href="' + esc(url) + '" download="' + esc(e.filename) + '"><svg class="icon icon-xs" aria-hidden="true"><use href="#i-download"></use></svg><span class="hl-name">' + esc(e.filename) + '</span><span class="hl-meta">' + fmtBytes(e.bytes) + " · " + esc(relativeTime(e.created_at)) + '</span></a></li>';
    }).join("");
  }
  openModal("export-modal");
  requestAnimationFrame(() => { try { els["export-download-link"].focus({ preventScroll: true }); } catch (e) { /* ignore */ } });
}
modalCleanups["export-modal"] = () => {
  const v = els["export-video"];
  if (!v) return;
  try { v.pause(); } catch (e) { /* ignore */ }
  v.removeAttribute("src");
  try { v.load(); } catch (e) { /* ignore */ }
};


/* -------------------------------------------------------------- skills --- */
async function toggleSkill(skillId) {
  if (!state.project || state.busy) return;
  const sk = (state.skills || []).find((s) => s.id === skillId);
  if (!sk) return;
  const loaded = (state.project.loaded_skills || []).includes(skillId);
  const res = await runBusy({ kind: "skill", skillId, title: sk.title || sk.id, load: !loaded }, async () => {
    const payload = await api("/api/projects/" + encodeURIComponent(state.projectId) + "/skills/load", { method: "POST", body: { skill_id: skillId, load: !loaded } });
    adoptServerPayload(payload, { full: true });
    return payload;
  }, { errorTitle: loaded ? "Couldn’t unload that skill" : "Couldn’t load that skill" });
  if (res.ok) showToast({ type: "success", title: loaded ? "Unloaded “" + (sk.title || sk.id) + "”" : "Loaded “" + (sk.title || sk.id) + "”", message: loaded ? "Mochi won’t use this playbook for the next plan." : "Mochi will use this playbook for the next plan." });
}

async function confirmDeleteSkill(skillId) {
  if (!state.project || state.busy) return;
  const sk = (state.skills || []).find((s) => s.id === skillId);
  if (!sk || sk.builtin) return;
  const ok = await confirmDialog({ title: "Delete “" + (sk.title || sk.id) + "”?", message: "This removes your custom playbook from this PC. Built-in skills are always kept.", okLabel: "Delete skill", cancelLabel: "Keep it", tone: "danger", icon: "trash" });
  if (!ok) return;
  const res = await runBusy({ kind: "skill", skillId }, async () => {
    await api("/api/skills/" + encodeURIComponent(skillId), { method: "DELETE" });
    await loadSkills(true);
    if (state.project && (state.project.loaded_skills || []).includes(skillId)) {
      const payload = await api("/api/projects/" + encodeURIComponent(state.projectId), { method: "PATCH", body: { loaded_skills: (state.project.loaded_skills || []).filter((x) => x !== skillId) } });
      adoptServerPayload(payload, { full: true });
    }
    return true;
  }, { errorTitle: "Couldn’t delete that skill" });
  if (res.ok) showToast({ type: "success", title: "Skill deleted", message: "“" + (sk.title || sk.id) + "” is gone from your library." });
}

function toggleSkillForm(force) {
  state.skillFormOpen = typeof force === "boolean" ? force : !state.skillFormOpen;
  renderSidebar();
  if (state.skillFormOpen) {
    requestAnimationFrame(() => { const ta = document.getElementById("skill-markdown"); if (ta) { try { ta.focus(); } catch (e) { /* ignore */ } } });
  }
}

const SKILL_TEMPLATE = [
  "---",
  "name: my-skill",
  "title: My Custom Skill",
  "description: A short sentence about what this skill helps Mochi do.",
  "triggers: [my skill, special moment]",
  "version: 0.1.0",
  "author: me",
  "---",
  "",
  "# My Custom Skill",
  "",
  "When this skill is active, help the user by:",
  "1. ...",
  "2. ...",
  "",
  "## Rules",
  "- Keep the cuts tight and purposeful.",
  "- Prefer complete sentences and clear hooks.",
  "- Explain choices in the plan checklist.",
].join("\n");

async function fillSkillTemplate() {
  if (state.busy) return;
  const ta = document.getElementById("skill-markdown");
  if (ta) state.skillDraft = ta.value;
  if ((state.skillDraft || "").trim()) {
    const ok = await confirmDialog({ title: "Replace your markdown?", message: "The starter template will replace what you have pasted in the custom skill box.", okLabel: "Use template", cancelLabel: "Keep mine", tone: "primary", icon: "book" });
    if (!ok) return;
  }
  state.skillDraft = SKILL_TEMPLATE;
  if (ta) { ta.value = state.skillDraft; ta.focus(); try { ta.setSelectionRange(0, 0); ta.scrollTop = 0; } catch (e) { /* ignore */ } }
}

async function importSkillFromForm() {
  if (!state.project || state.busy) return;
  const ta = document.getElementById("skill-markdown");
  if (ta) state.skillDraft = ta.value;
  const md = (state.skillDraft || "").trim();
  if (!md) { showToast({ type: "info", title: "Paste a skill first", message: "Paste a SKILL.md (or insert the starter template), then import." }); if (ta) ta.focus(); return; }
  const res = await runBusy({ kind: "skillImport" }, async () => {
    const data = await api("/api/skills/import", { method: "POST", body: { markdown: md, filename: "my-skill.md" } });
    await loadSkills(true);
    state.skillDraft = "";
    state.skillFormOpen = false;
    return data;
  }, { errorTitle: "Couldn’t import that skill" });
  if (res.ok) {
    const sk = (res.result && res.result.skill) || {};
    showToast({ type: "success", title: "Added “" + (sk.title || sk.id || "your skill") + "”", message: "Press Load on its card to teach Mochi this playbook." });
  }
}

/* ------------------------------------------------------------- settings -- */
function applySettingsChrome() {
  const s = state.settings || {};
  const prov = s.provider === "openai" ? "openai" : "ollama";
  const badge = els["provider-badge"];
  if (!badge) return;
  badge.dataset.provider = prov;
  if (prov === "openai") {
    badge.textContent = "Cloud";
    badge.title = "Cloud planner: transcript text is sent to your provider";
    els["ask-model-note"].textContent = ((s.openai && s.openai.model) || "OpenAI-compatible API") + " · cloud";
  } else {
    badge.textContent = "Local";
    badge.title = "Local planner: nothing leaves this PC";
    els["ask-model-note"].textContent = ((s.ollama && s.ollama.model) || "qwen3:4b") + " · Ollama on this PC";
  }
}

function makeSettingsDraft(cfg) {
  const s = cfg || {};
  return {
    provider: s.provider === "openai" ? "openai" : "ollama",
    ollama: { host: (s.ollama && s.ollama.host) || "http://127.0.0.1:11434", model: (s.ollama && s.ollama.model) || "qwen3:4b" },
    openai: { base_url: (s.openai && s.openai.base_url) || "", model: (s.openai && s.openai.model) || "", apiKey: "" },
    hasKey: !!(s.openai && s.openai.has_key),
  };
}

function readSettingsForm() {
  if (!state.settingsDraft) return;
  const d = state.settingsDraft;
  d.ollama = { host: els["ollama-host"].value, model: els["ollama-model"].value };
  d.openai = { base_url: els["openai-base-url"].value, model: els["openai-model"].value, apiKey: els["openai-key"].value };
}

function validateSettingsDraft(provider, requireModel) {
  const d = state.settingsDraft;
  if (!d) return "Settings aren’t ready yet.";
  if (provider === "ollama") {
    const host = String(d.ollama.host || "").trim();
    if (!host) return "Add an Ollama host, e.g. http://127.0.0.1:11434.";
    if (!host.startsWith("http://") && !host.startsWith("https://")) return "The Ollama host should start with http:// or https://.";
    if (requireModel && !String(d.ollama.model || "").trim()) return "Add the Ollama model to use, e.g. qwen3:4b.";
  } else {
    const url = String(d.openai.base_url || "").trim();
    if (!url) return "Add the API base URL, e.g. https://api.openai.com/v1.";
    if (!url.startsWith("http://") && !url.startsWith("https://")) return "The base URL should start with http:// or https://.";
    if (requireModel && !String(d.openai.model || "").trim()) return "Add the model name to use, e.g. gpt-4o-mini.";
  }
  return "";
}

function buildSettingsPayload() {
  const d = state.settingsDraft;
  const payload = {
    provider: d.provider === "openai" ? "openai" : "ollama",
    ollama: { host: String(d.ollama.host || "").trim(), model: String(d.ollama.model || "").trim() },
    openai: { base_url: String(d.openai.base_url || "").trim(), model: String(d.openai.model || "").trim() },
  };
  const key = String(d.openai.apiKey || "").trim();
  if (key) payload.openai.api_key = key;
  return payload;
}

async function saveSettingsDraftFromModal() {
  const saved = await api("/api/settings", { method: "PATCH", body: buildSettingsPayload() });
  if (saved) state.settings = saved;
  state.settingsDraft = makeSettingsDraft(state.settings);
  applySettingsChrome();
  return saved;
}

function syncSettingsModal() {
  const d = state.settingsDraft;
  if (!d) return;
  const busy = !!state.settingsBusy;
  for (const card of $$(".provider-card")) {
    const on = card.dataset.provider === d.provider;
    card.setAttribute("aria-checked", on ? "true" : "false");
    card.disabled = busy;
  }
  els["settings-panel-ollama"].hidden = d.provider !== "ollama";
  els["settings-panel-openai"].hidden = d.provider !== "openai";
  els["ollama-host"].value = d.ollama.host || "";
  els["ollama-model"].value = d.ollama.model || "";
  els["openai-base-url"].value = d.openai.base_url || "";
  els["openai-model"].value = d.openai.model || "";
  els["openai-key"].value = d.openai.apiKey || "";
  els["openai-key"].placeholder = d.hasKey ? "•••••••• saved — type to replace" : "sk-… paste your API key";
  els["openai-key-state"].textContent = d.hasKey ? "Key saved on this PC" : "No key saved yet";
  els["openai-key-state"].classList.toggle("is-saved", !!d.hasKey);
  els["openai-key-hint"].textContent = d.hasKey ? "A key is saved in data/config.json on this PC. Leave this blank to keep it; type a new key only to replace it." : "Stored only in data/config.json on this PC. Leave blank to keep a saved key.";
  for (const id of ["ollama-host", "ollama-model", "openai-base-url", "openai-model", "openai-key"]) els[id].disabled = busy;
  for (const provider of ["ollama", "openai"]) {
    const st = state.settingsStatus[provider];
    const statusEl = els[provider + "-test-status"];
    const testBtn = els[provider + "-test-btn"];
    const labelSpan = testBtn.querySelector("span");
    const isBusy = state.settingsBusy === provider;
    testBtn.disabled = busy;
    testBtn.classList.toggle("is-busy", isBusy);
    if (labelSpan) labelSpan.textContent = isBusy ? (provider === "ollama" ? "Testing Ollama…" : "Testing provider…") : "Test connection & list models";
    statusEl.className = "test-status" + (st && st.state === "ok" ? " is-ok" : "") + (st && st.state === "error" ? " is-error" : "");
    if (st && st.state === "loading") statusEl.innerHTML = '<span class="spinner spinner-dark" aria-hidden="true"></span>' + esc(st.text || "Testing…");
    else statusEl.textContent = st ? (st.text || "") : "";
    const models = state.settingsModels[provider] || [];
    const picker = els[provider + "-model-picker"];
    const select = els[provider + "-model-select"];
    picker.hidden = !models.length;
    if (models.length) {
      const signature = models.join("|");
      if (select.dataset.modelsFor !== signature) {
        select.innerHTML = '<option value="">Pick a model…</option>' + models.map((m) => '<option value="' + esc(m) + '">' + esc(m) + '</option>').join("");
        select.dataset.modelsFor = signature;
      }
      select.value = models.includes(d[provider].model) ? d[provider].model : "";
      select.disabled = busy;
    }
  }
  const saveBtn = els["settings-save-btn"];
  saveBtn.disabled = busy;
  saveBtn.classList.toggle("is-busy", state.settingsBusy === "save");
}

function openSettingsModal() {
  if (!state.settings) { showToast({ type: "error", title: "Settings aren’t loaded", message: "Give it a second, then try again." }); return; }
  if (state.busy) { showToast({ type: "info", title: "Mochi is busy", message: "Finish the current step, then tweak the settings." }); return; }
  state.settingsDraft = makeSettingsDraft(state.settings);
  state.settingsModels = { ollama: null, openai: null };
  state.settingsStatus = { ollama: null, openai: null };
  state.settingsBusy = null;
  syncSettingsModal();
  openModal("settings-modal");
  requestAnimationFrame(() => {
    const target = state.settingsDraft && state.settingsDraft.provider === "openai" ? els["openai-base-url"] : els["ollama-host"];
    try { target.focus({ preventScroll: true }); target.select(); } catch (e) { /* ignore */ }
  });
}

function setSettingsProvider(provider) {
  if (state.settingsBusy || !state.settingsDraft) return;
  if (provider !== "ollama" && provider !== "openai") return;
  readSettingsForm();
  state.settingsDraft.provider = provider;
  syncSettingsModal();
}

async function handleSettingsSave(e) {
  e.preventDefault();
  if (state.settingsBusy || !state.settingsDraft) return;
  readSettingsForm();
  const provider = state.settingsDraft.provider;
  const msg = validateSettingsDraft(provider, true);
  if (msg) { state.settingsStatus[provider] = { state: "error", text: msg }; syncSettingsModal(); showToast({ type: "error", title: "Check these settings", message: msg }); return; }
  state.settingsBusy = "save";
  syncSettingsModal();
  try {
    await saveSettingsDraftFromModal();
    state.settingsStatus[provider] = { state: "ok", text: "Saved — ready for the next plan." };
    showToast({ type: "success", title: "Settings saved", message: "Mochi will use this brain the next time you plan." });
  } catch (err) {
    state.settingsStatus[provider] = { state: "error", text: err && err.message ? err.message : String(err) };
    showToast({ type: "error", title: "Couldn’t save settings", message: (err && err.message) || String(err) });
  } finally {
    state.settingsBusy = null;
    syncSettingsModal();
  }
}

async function handleSettingsTest(provider) {
  if (state.settingsBusy || !state.settingsDraft) return;
  readSettingsForm();
  const msg = validateSettingsDraft(provider, false);
  if (msg) { state.settingsStatus[provider] = { state: "error", text: msg }; syncSettingsModal(); showToast({ type: "error", title: "Check these settings", message: msg }); return; }
  state.settingsBusy = provider;
  state.settingsStatus[provider] = { state: "loading", text: provider === "ollama" ? "Saving, then waking Ollama… (first start can take a few seconds)" : "Saving, then asking the provider for its model list…" };
  syncSettingsModal();
  try {
    await saveSettingsDraftFromModal();
    const data = await api("/api/models?provider=" + encodeURIComponent(provider));
    const models = Array.isArray(data && data.models) ? data.models.filter(Boolean) : [];
    state.settingsModels[provider] = models;
    if (data && data.error) state.settingsStatus[provider] = { state: "error", text: String(data.error) };
    else if (!models.length) state.settingsStatus[provider] = { state: "error", text: provider === "ollama" ? "Ollama answered, but no models are installed. Pull one (for example: ollama pull qwen3:4b), then test again." : "Connected, but the provider returned no models. Check the model name or account access." };
    else state.settingsStatus[provider] = { state: "ok", text: "Connected — " + models.length + " model" + (models.length === 1 ? "" : "s") + " found. Pick one below if you like." };
  } catch (err) {
    state.settingsStatus[provider] = { state: "error", text: err && err.message ? err.message : String(err) };
  } finally {
    state.settingsBusy = null;
    syncSettingsModal();
  }
}

function handleSettingsModelSelect(provider, value) {
  if (!value || state.settingsBusy || !state.settingsDraft) return;
  state.settingsDraft[provider].model = value;
  state.settingsDraft.provider = provider;
  state.settingsStatus[provider] = { state: "ok", text: "Picked “" + value + "” — press Save settings to use it." };
  syncSettingsModal();
}


/* ------------------------------------------------------ sidebar events --- */
function setSidebarTab(tab, opts = {}) {
  if (!state.project) return;
  if (!["media", "skills", "activity"].includes(tab)) return;
  state.sidebarTab = tab;
  els["sidebar-body"].scrollTop = 0;
  renderSidebar();
  if (tab === "skills" && !state.skills && !state.skillsLoading) loadSkills();
  if (opts.focusDropzone) {
    requestAnimationFrame(() => { const dz = document.getElementById("media-dropzone"); if (dz) { try { dz.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } });
  }
}

function openFilePicker() {
  if (!state.project) return;
  if (state.busy) { showToast({ type: "info", title: "One moment", message: "Finish the current step before adding more files." }); return; }
  try { els["media-file-input"].click(); } catch (e) { /* ignore */ }
}

function handleSidebarClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const preview = t.closest("[data-media-preview]");
  if (preview) { selectMediaById(preview.dataset.mediaPreview); return; }
  const add = t.closest("[data-media-add]");
  if (add) { if (!add.disabled) addClipFromMedia(add.dataset.mediaAdd); return; }
  const rem = t.closest("[data-media-remove]");
  if (rem) { if (!rem.disabled) confirmRemoveMedia(rem.dataset.mediaRemove); return; }
  if (t.closest("#media-add-btn") || t.closest("#media-dropzone")) { openFilePicker(); return; }
  const toggle = t.closest("[data-skill-toggle]");
  if (toggle) { if (!toggle.disabled) toggleSkill(toggle.dataset.skillToggle); return; }
  const del = t.closest("[data-skill-delete]");
  if (del) { if (!del.disabled) confirmDeleteSkill(del.dataset.skillDelete); return; }
  if (t.closest("#skill-import-toggle")) { toggleSkillForm(); return; }
  if (t.closest("#skill-template-btn")) { fillSkillTemplate(); return; }
  if (t.closest("#skill-import-btn")) { importSkillFromForm(); return; }
  const retry = t.closest("[data-skills-retry]");
  if (retry) { loadSkills(true); return; }
  if (t.closest("#activity-refresh")) { refreshActivity(); return; }
}

async function refreshActivity() {
  if (!state.project || state.busy) return;
  const saved = await savePendingNow();
  if (!saved) return;
  try {
    const payload = await api("/api/projects/" + encodeURIComponent(state.projectId));
    if (payload && payload.id === state.projectId) { adoptServerPayload(payload, { full: true }); showToast({ type: "info", title: "Activity refreshed", message: "All up to date.", duration: 2500 }); }
  } catch (err) { showErrorToast("Couldn’t refresh activity", err); }
}

/* ------------------------------------------------------ project events --- */
function handleProjectListClick(e) {
  const t = e.target;
  if (!t || !t.closest) return;
  const openBtn = t.closest("[data-project-open]");
  if (openBtn) {
    const id = openBtn.dataset.projectOpen;
    if (id === state.projectId) { closePopover(); return; }
    closePopover();
    openProject(id);
    return;
  }
  const renameBtn = t.closest("[data-project-rename]");
  if (renameBtn) {
    const p = state.projects.find((x) => x.id === renameBtn.dataset.projectRename);
    closePopover();
    if (p) openProjectModal("rename", p);
    return;
  }
  const delBtn = t.closest("[data-project-delete]");
  if (delBtn) { closePopover(); confirmDeleteProject(delBtn.dataset.projectDelete); return; }
}

function handleSaveStatusClick() {
  if (!state.project || state.busy) return;
  if (!(state.save.dirty || state.save.error || state.save.timer)) return;
  if (state.save.timer) { clearTimeout(state.save.timer); state.save.timer = null; }
  state.save.dirty = true;
  renderSaveStatus();
  enqueue(doClipSave).catch((err) => { console.error("Clip save failed", err); });
}

function updateProjectLook(fields) {
  if (!state.project || state.busy) return;
  const pid = state.projectId;
  runBusy({ kind: "setting" }, async () => {
    const payload = await api("/api/projects/" + encodeURIComponent(pid), { method: "PATCH", body: fields });
    adoptServerPayload(payload, { full: false });
    return payload;
  }, { errorTitle: "Couldn’t update the project look" });
}

/* ----------------------------------------------------- inspector events --- */
function bindInspectorEvents() {
  els["aspect-group"].addEventListener("click", (e) => { const b = e.target.closest("[data-aspect]"); if (b && !b.disabled) updateProjectLook({ aspect: b.dataset.aspect }); });
  els["fit-group"].addEventListener("click", (e) => { const b = e.target.closest("[data-fit]"); if (b && !b.disabled) updateProjectLook({ fit: b.dataset.fit }); });
  els["captions-enabled"].addEventListener("change", (e) => { if (!state.busy) updateProjectLook({ captions: { enabled: !!e.target.checked } }); });
  els["caption-style"].addEventListener("change", (e) => { if (!state.busy) updateProjectLook({ captions: { style: e.target.value === "bold" ? "bold" : "plain" } }); });
  els["clip-start"].addEventListener("change", () => commitClipRange("start"));
  els["clip-end"].addEventListener("change", () => commitClipRange("end"));
  els["clip-speed-range"].addEventListener("input", (e) => setClipSpeed(parseFloat(e.target.value), true));
  els["clip-speed-range"].addEventListener("change", () => { if (!state.busy) syncInspector({ force: true }); });
  els["clip-speed"].addEventListener("change", () => { const raw = parseFloat(els["clip-speed"].value); if (!Number.isFinite(raw)) { showToast({ type: "error", title: "That’s not a number", message: "Use a speed between 0.25 and 4, e.g. 1.5." }); syncInspector({ force: true }); return; } setClipSpeed(raw, false); });
  els["clip-volume-range"].addEventListener("input", (e) => setClipVolume(e.target.value));
  els["clip-volume-range"].addEventListener("change", () => { if (!state.busy) syncInspector({ force: true }); });
  els["clip-preset"].addEventListener("change", (e) => applyPresetToClip(e.target.value));
  els["clip-brightness"].addEventListener("input", (e) => setClipTone("brightness", e.target.value));
  els["clip-contrast"].addEventListener("input", (e) => setClipTone("contrast", e.target.value));
  els["clip-saturation"].addEventListener("input", (e) => setClipTone("saturation", e.target.value));
  els["clip-grade-reset"].addEventListener("click", resetClipGrade);
  els["clip-transition"].addEventListener("change", (e) => setTransitionType(e.target.value));
  els["clip-transition-duration"].addEventListener("input", (e) => setFadeDuration(e.target.value));
  els["clip-transition-duration"].addEventListener("change", () => { if (!state.busy) syncInspector({ force: true }); });
  els["clip-split"].addEventListener("click", () => splitAtPlayhead());
  els["clip-move-left"].addEventListener("click", () => moveSelectedClip(-1));
  els["clip-move-right"].addEventListener("click", () => moveSelectedClip(1));
  els["clip-duplicate"].addEventListener("click", duplicateSelectedClip);
  els["clip-delete"].addEventListener("click", deleteSelectedClip);
}

/* ------------------------------------------------------ timeline events --- */
function bindTimelineEvents() {
  els["tl-split-btn"].addEventListener("click", () => splitAtPlayhead());
  els["timeline-clips"].addEventListener("click", (e) => {
    const btn = e.target.closest ? e.target.closest(".clip-block") : null;
    if (!btn) return;
    const id = btn.dataset.clipId;
    if (!id) return;
    if (state.busy) return;
    const idx = state.clips.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const c = state.clips[idx];
    selectClip(id, { playhead: state.timelineRanges[idx].start, sourceTime: c.start });
  });
  const canvas = els["timeline-canvas"];
  canvas.addEventListener("pointerdown", startScrub);
  canvas.addEventListener("pointermove", moveScrub);
  canvas.addEventListener("pointerup", endScrub);
  canvas.addEventListener("pointercancel", endScrub);
  canvas.addEventListener("lostpointercapture", (e) => { if (scrub.active) endScrub(e); });
  els["timeline-empty"].addEventListener("click", (e) => { const g = e.target.closest ? e.target.closest("[data-guide-action]") : null; if (g) handleGuideAction(g.dataset.guideAction); });
}

/* --------------------------------------------------------- video events --- */
function bindVideoEvents() {
  const v = els["preview-video"];
  v.addEventListener("loadedmetadata", onVideoLoadedMetadata);
  v.addEventListener("loadeddata", () => { els["preview-loading"].hidden = true; updatePreviewTime(); });
  v.addEventListener("canplay", () => { els["preview-loading"].hidden = true; });
  v.addEventListener("playing", () => { els["preview-loading"].hidden = true; });
  v.addEventListener("waiting", () => { if (state.previewMediaId) els["preview-loading"].hidden = false; });
  v.addEventListener("durationchange", updatePreviewTime);
  v.addEventListener("timeupdate", onVideoTimeUpdate);
  v.addEventListener("play", onVideoPlay);
  v.addEventListener("pause", onVideoPause);
  v.addEventListener("ended", onVideoEnded);
  v.addEventListener("seeked", onVideoSeeked);
  v.addEventListener("error", onVideoError);
}

/* ----------------------------------------------------- modal + settings --- */
function bindModalEvents() {
  for (const bd of $$(".modal-backdrop")) {
    bd.addEventListener("click", (e) => { if (e.target === bd) dismissModal(bd); });
  }
  document.addEventListener("click", (e) => {
    const closer = e.target && e.target.closest ? e.target.closest("[data-close-modal]") : null;
    if (!closer) return;
    const modal = closer.closest(".modal-backdrop");
    if (modal) dismissModal(modal);
  });
  els["confirm-ok"].addEventListener("click", () => resolveConfirm(true));
  els["confirm-cancel"].addEventListener("click", () => resolveConfirm(false));
  els["project-form"].addEventListener("submit", handleProjectFormSubmit);
  els["settings-form"].addEventListener("submit", handleSettingsSave);
  for (const card of $$(".provider-card")) card.addEventListener("click", () => setSettingsProvider(card.dataset.provider));
  els["ollama-test-btn"].addEventListener("click", () => handleSettingsTest("ollama"));
  els["openai-test-btn"].addEventListener("click", () => handleSettingsTest("openai"));
  els["ollama-model-select"].addEventListener("change", (e) => handleSettingsModelSelect("ollama", e.target.value));
  els["openai-model-select"].addEventListener("change", (e) => handleSettingsModelSelect("openai", e.target.value));
  els["settings-modal"].addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && e.target.tagName === "INPUT") { /* let the form submit */ } });
}

/* --------------------------------------------------------- global events --- */
function handleGlobalKeydown(e) {
  if (e.key === "Escape") {
    if (state.popoverOpen) { closePopover(); e.preventDefault(); return; }
    const open = Array.from(document.querySelectorAll(".modal-backdrop:not([hidden])")).pop();
    if (open) { if (open.id === "confirm-modal") resolveConfirm(false); else closeModal(open.id); e.preventDefault(); }
    return;
  }
  if (e.key === "Tab") { trapFocus(e); return; }
  if (document.querySelector(".modal-backdrop:not([hidden])")) return;
  const target = e.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
  const typing = tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable);
  if (typing || !state.project) return;
  const interactive = target && target.closest ? target.closest("button, a, input, textarea, select, summary, video, [contenteditable], [role=button]") : null;
  if ((e.key === "s" || e.key === "S") && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (interactive && !(target.closest && target.closest(".clip-block"))) return;
    if (state.busy) return;
    e.preventDefault();
    splitAtPlayhead();
    return;
  }
  if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (interactive || state.busy) return;
    e.preventDefault();
    togglePreviewPlayback();
  }
}

function hasFileDrag(e) {
  try { return !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf("Files") >= 0); } catch (err) { return false; }
}
function bindGlobalEvents() {
  document.addEventListener("keydown", handleGlobalKeydown);
  document.addEventListener("pointerdown", (e) => { if (state.popoverOpen && e.target && e.target.closest && !e.target.closest("#project-switch")) closePopover(); });
  window.addEventListener("dragenter", (e) => { if (!hasFileDrag(e)) return; e.preventDefault(); state.dragDepth++; if (state.project && !state.busy) els["drop-overlay"].hidden = false; });
  window.addEventListener("dragover", (e) => { if (!hasFileDrag(e)) return; e.preventDefault(); try { e.dataTransfer.dropEffect = "copy"; } catch (err) { /* ignore */ } });
  window.addEventListener("dragleave", () => { state.dragDepth = Math.max(0, state.dragDepth - 1); if (state.dragDepth === 0) els["drop-overlay"].hidden = true; });
  window.addEventListener("drop", (e) => {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return;
    e.preventDefault();
    state.dragDepth = 0;
    els["drop-overlay"].hidden = true;
    if (!state.project) return;
    handleFiles(files);
  });
  window.addEventListener("blur", () => { state.dragDepth = 0; els["drop-overlay"].hidden = true; });
  window.addEventListener("beforeunload", (e) => { if (state.project && (state.save.dirty || state.save.error)) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && state.project && !state.busy && (state.save.dirty || state.save.timer)) {
      if (state.save.timer) { clearTimeout(state.save.timer); state.save.timer = null; }
      state.save.dirty = true;
      enqueue(doClipSave).catch(() => {});
    }
  });
  setInterval(updateRelativeTimes, 30000);
}

function bindStaticEvents() {
  els["boot-retry"].addEventListener("click", () => window.location.reload());
  els["welcome-form"].addEventListener("submit", handleWelcomeSubmit);
  els["project-picker-btn"].addEventListener("click", () => toggleProjectPopover());
  els["popover-new-project"].addEventListener("click", () => { closePopover(); openProjectModal("new", null); });
  els["project-list"].addEventListener("click", handleProjectListClick);
  els["settings-btn"].addEventListener("click", openSettingsModal);
  els["export-btn"].addEventListener("click", handleExport);
  els["save-status"].addEventListener("click", handleSaveStatusClick);
  els["ask-btn"].addEventListener("click", handleAskMochi);
  els["transcribe-btn"].addEventListener("click", handleTranscribe);
  els["prompt-input"].addEventListener("input", () => {
    state.promptDraft = els["prompt-input"].value;
    if (state.projectId) {
      state.promptDrafts[state.projectId] = state.promptDraft;
      if (state.promptDraftTimer) clearTimeout(state.promptDraftTimer);
      state.promptDraftTimer = setTimeout(persistPromptDrafts, 350);
    }
  });
  els["prompt-suggestions"].addEventListener("click", (e) => {
    const chip = e.target.closest ? e.target.closest("[data-prompt]") : null;
    if (!chip || chip.disabled || state.busy) return;
    els["prompt-input"].value = chip.dataset.prompt;
    state.promptDraft = chip.dataset.prompt;
    if (state.projectId) { state.promptDrafts[state.projectId] = state.promptDraft; persistPromptDrafts(); }
    try { els["prompt-input"].focus(); } catch (err) { /* ignore */ }
  });
  for (const t of $$(".tab")) t.addEventListener("click", () => setSidebarTab(t.dataset.tab));
  const tabbar = els["tab-media"].parentElement;
  tabbar.addEventListener("keydown", (e) => {
    const tabs = $$(".tab", tabbar);
    const cur = tabs.indexOf(document.activeElement);
    if (cur < 0) return;
    let next = -1;
    if (e.key === "ArrowRight") next = (cur + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (cur - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    tabs[next].focus();
    setSidebarTab(tabs[next].dataset.tab);
  });
  els["sidebar-body"].addEventListener("click", handleSidebarClick);
  els["sidebar-body"].addEventListener("keydown", (e) => {
    const dz = e.target && e.target.id === "media-dropzone" ? e.target : null;
    if (dz && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openFilePicker(); }
  });
  els["sidebar-body"].addEventListener("input", (e) => { if (e.target && e.target.id === "skill-markdown") state.skillDraft = e.target.value; });
  els["media-file-input"].addEventListener("change", () => { const files = els["media-file-input"].files; handleFiles(files); try { els["media-file-input"].value = ""; } catch (e) { /* ignore */ } });
  els["plan-area"].addEventListener("click", (e) => {
    if (!e.target || !e.target.closest) return;
    const show = e.target.closest("[data-show-plan]");
    if (show) { showLastPlan(); return; }
    const discard = e.target.closest("[data-plan-discard]");
    if (discard) { if (!discard.disabled) discardPlan(); return; }
    const applyBtn = e.target.closest("[data-plan-apply]");
    if (applyBtn) { if (!applyBtn.disabled) handleApplyPlan(applyBtn); return; }
    const guide = e.target.closest("[data-guide-action]");
    if (guide) { handleGuideAction(guide.dataset.guideAction); return; }
  });
  bindInspectorEvents();
  bindTimelineEvents();
  bindVideoEvents();
  bindModalEvents();
  bindGlobalEvents();
}

/* --------------------------------------------------------------- boot ---- */
let __mochicutBooted = false;
async function init() {
  if (__mochicutBooted) return;
  __mochicutBooted = true;
  cacheEls();
  state.promptDrafts = readLocal(LS_PROMPTS, {}) || {};
  state.dismissedPlans = readLocal(LS_DISMISSED, {}) || {};
  bindStaticEvents();
  try {
    const results = await Promise.all([api("/api/meta"), api("/api/settings"), api("/api/projects"), api("/api/skills")]);
    state.meta = results[0] || {};
    state.settings = results[1] || {};
    state.projects = (results[2] && results[2].projects) || [];
    state.skills = (results[3] && results[3].skills) || [];
    buildPresetOptions();
    applySettingsChrome();
    if (state.projects.length) {
      const ok = await openProject(state.projects[0].id, { initial: true });
      if (ok) hideBoot();
    } else {
      showWelcome();
    }
  } catch (err) {
    showBootError(err);
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();

