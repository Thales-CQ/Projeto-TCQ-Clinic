// Shared, framework-light toast store.
// Features report operation results; Toast renders them once, above the routes.
const TONES = new Set(["success", "error"]);
const DISPLAY_TIME = 5000;

let current = null;
let nextId = 0;
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

function clearTimer(toast) {
  if (toast?.timer === null || toast?.timer === undefined) return;
  clearTimeout(toast.timer);
}

function scheduleDismiss(toast) {
  if (typeof window === "undefined") return null;
  return setTimeout(() => dismissToast(), toast.remaining);
}

export function subscribeToast(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToastSnapshot() {
  return current;
}

export function showToast({ message, tone = "success" }) {
  if (!message) return null;
  clearTimer(current);
  current = {
    id: ++nextId,
    message,
    tone: TONES.has(tone) ? tone : "success",
    remaining: DISPLAY_TIME,
    startedAt: 0,
    paused: false,
    timer: null,
  };
  current.startedAt = Date.now();
  current.timer = scheduleDismiss(current);
  notify();
  return current.id;
}

export function showSuccess(message) {
  return showToast({ message, tone: "success" });
}

export function showError(message) {
  return showToast({ message, tone: "error" });
}

export function pauseToast() {
  if (!current || current.paused) return;
  clearTimer(current);
  current = {
    ...current,
    remaining: Math.max(0, current.remaining - (Date.now() - current.startedAt)),
    paused: true,
    timer: null,
  };
  notify();
}

export function resumeToast() {
  if (!current || !current.paused) return;
  const resumed = { ...current, paused: false, startedAt: Date.now(), timer: null };
  resumed.timer = scheduleDismiss(resumed);
  current = resumed;
  notify();
}

export function dismissToast() {
  if (!current) return;
  clearTimer(current);
  current = null;
  notify();
}
