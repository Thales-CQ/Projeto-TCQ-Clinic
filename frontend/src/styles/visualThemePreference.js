import { DEFAULT_VISUAL_THEME, isVisualTheme } from "./themeRegistry.js";

export const SKIN_STORAGE_KEY = "clinic-ui-skin";

function browserStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function browserDocument() {
  if (typeof document === "undefined") return null;
  return document;
}

export function readStoredVisualTheme(storage = browserStorage()) {
  try {
    const value = storage?.getItem(SKIN_STORAGE_KEY);
    return isVisualTheme(value) ? value : null;
  } catch {
    return null;
  }
}

export function storeVisualTheme(value, storage = browserStorage()) {
  if (!isVisualTheme(value)) return;
  try {
    storage?.setItem(SKIN_STORAGE_KEY, value);
  } catch {
    // Storage failures must not prevent the template from being applied.
  }
}

export function applyVisualTheme(value, documentTarget = browserDocument()) {
  if (!documentTarget?.documentElement) return;
  documentTarget.documentElement.dataset.skin = isVisualTheme(value) ? value : DEFAULT_VISUAL_THEME;
}
