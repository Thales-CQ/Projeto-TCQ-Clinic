// One shared unsaved-form guard for the hash-based router and browser unload.
import { requestConfirmation } from "./confirmationState.js";

const listeners = new Set();
let active = false;

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribeUnsaved(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getUnsavedSnapshot() {
  return active;
}

export function isUnsaved() {
  return active;
}

export function markUnsaved() {
  if (active) return;
  active = true;
  notify();
}

export function clearUnsaved() {
  if (!active) return;
  active = false;
  notify();
}

export function confirmLeave() {
  if (!active) return Promise.resolve(true);
  return requestConfirmation({
    title: "Descartar alterações não salvas?",
    description: "As mudanças feitas neste formulário ainda não foram salvas. Ao sair, elas serão perdidas.",
    confirmLabel: "Sair sem salvar",
    cancelLabel: "Continuar editando",
    tone: "danger",
  });
}

// Explicit cancel buttons use the same decision: keep the form mounted when the
// user chooses to continue, otherwise clear the guard before leaving it.
export async function confirmDiscard(onDiscard) {
  if (!(await confirmLeave())) return false;
  clearUnsaved();
  onDiscard?.();
  return true;
}

// Navigation in this app is always a hash change. Ask before changing it so the
// form stays mounted when the user decides to keep editing.
export async function guardedSetHash(nextHash) {
  if (!nextHash || nextHash === window.location.hash) return false;
  if (!(await confirmLeave())) return false;
  clearUnsaved();
  window.location.hash = nextHash;
  return true;
}

// Mounted once, outside the routed tree. Capture-phase intercepts every hash
// link before the router sees the navigation.
export function attachUnsavedGuard() {
  function handleClick(event) {
    if (!active || typeof event.target?.closest !== "function") return;
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    const nextHash = anchor.getAttribute("href");
    if (!nextHash || nextHash === window.location.hash) return;
    event.preventDefault();
    event.stopPropagation();
    void guardedSetHash(nextHash);
  }

  function handleBeforeUnload(event) {
    if (!active) return;
    event.preventDefault();
    event.returnValue = "";
  }

  document.addEventListener("click", handleClick, true);
  window.addEventListener("beforeunload", handleBeforeUnload);
  return () => {
    document.removeEventListener("click", handleClick, true);
    window.removeEventListener("beforeunload", handleBeforeUnload);
  };
}
