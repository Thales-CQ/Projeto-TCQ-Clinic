// Shared, framework-light confirmation store.
// Hooks request a decision without owning a modal; ConfirmDialog renders it.
const DEFAULTS = {
  title: "Confirmar ação",
  description: "",
  confirmLabel: "Confirmar",
  cancelLabel: "Cancelar",
  tone: "attention",
};

let current = null;
let resolver = null;
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribeConfirmation(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getConfirmationSnapshot() {
  return current;
}

export function requestConfirmation(options) {
  // A second request supersedes the first one instead of stacking dialogs.
  if (resolver) resolver(false);
  current = { ...DEFAULTS, ...options };
  notify();
  return new Promise((resolve) => { resolver = resolve; });
}

export function settleConfirmation(result) {
  const resolve = resolver;
  resolver = null;
  current = null;
  notify();
  if (resolve) resolve(Boolean(result));
}
