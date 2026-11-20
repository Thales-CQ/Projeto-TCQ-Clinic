// Pure state transitions for the Bandeja mobile drawer.
// Kept out of the component so navigation behaviour is testable without a DOM.

export const CLOSED_DRAWER = Object.freeze({ open: false, panel: null });

export function openDrawer() {
  return { open: true, panel: null };
}

export function closeDrawer() {
  return CLOSED_DRAWER;
}

export function openPanel(panelId) {
  return { open: true, panel: panelId };
}

export function backToRoot() {
  return { open: true, panel: null };
}

// Escape steps out of a category before closing the drawer, like a native app.
export function retreat(state) {
  if (!state?.open) return CLOSED_DRAWER;
  return state.panel ? backToRoot() : closeDrawer();
}

export function resolvePanel(items, panelId) {
  if (!panelId) return null;
  const category = items.find((item) => item.id === panelId && item.children?.length);
  if (!category) return null;
  return { title: category.label, items: category.children };
}

export function profileInitials(user) {
  const name = user?.full_name?.trim() || user?.username?.trim() || "";
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toLocaleUpperCase("pt-BR");
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase("pt-BR");
}

export function profileRole(user) {
  const names = Array.isArray(user?.profiles)
    ? user.profiles.map((profile) => profile?.name?.trim()).filter(Boolean)
    : [];
  if (names.length > 0) return names.join(", ");
  return user?.is_admin === true ? "Administrador" : "";
}
