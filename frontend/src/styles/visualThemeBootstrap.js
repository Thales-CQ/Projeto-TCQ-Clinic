import { applyVisualTheme, readStoredVisualTheme } from "./visualThemePreference.js";

// Runs before the React entry module so the first paint already uses the
// stored visual template. Color themes stay limited to the backend contract.
const THEME_STORAGE_KEY = "clinic-ui-theme";
const COLOR_THEMES = ["light", "dark"];

function resolveColorTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (COLOR_THEMES.includes(stored)) return stored;
  } catch {
    // Storage can be blocked; fall through to the system preference.
  }

  return typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

document.documentElement.dataset.theme = resolveColorTheme();
applyVisualTheme(readStoredVisualTheme());
