// Single source of truth for the selectable visual templates.
//
// To add another template:
// 1. Add an entry here with a unique `id`, labels and `swatch` colors;
// 2. Add `:root[data-skin="<id>"]` and, when needed,
//    `:root[data-skin="<id>"][data-theme="dark"]` token blocks to themes.css;
// 3. Add a skin layer only when the template changes structure, not just color.
//
// No component, route, permission, API or backend change is required: the
// picker renders straight from this registry, including its previews.
export const VISUAL_THEMES = Object.freeze([
  Object.freeze({
    id: "classic",
    label: "Clássico",
    hint: "Azul-nevoeiro e teal",
    swatch: Object.freeze({
      light: "#f3f8fc",
      lightAccent: "#087f83",
      dark: "#25272a",
      darkAccent: "#e2b84a",
    }),
  }),
  Object.freeze({
    id: "tray",
    label: "Bandeja de vidro",
    hint: "Acrílico, aço escovado e cobalto",
    swatch: Object.freeze({
      light: "#e8edf4",
      lightAccent: "#2b4cc4",
      dark: "#0a1322",
      darkAccent: "#7fa0ff",
    }),
  }),
]);

export const DEFAULT_VISUAL_THEME = VISUAL_THEMES[0].id;

const VISUAL_THEME_IDS = VISUAL_THEMES.map((theme) => theme.id);

export function isVisualTheme(value) {
  return VISUAL_THEME_IDS.includes(value);
}
