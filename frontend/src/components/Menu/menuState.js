export function toggleMenuPath(currentPath, parentPath, itemId) {
  const targetPath = [...parentPath, itemId];
  const isOpen = currentPath.length >= targetPath.length
    && targetPath.every((id, index) => currentPath[index] === id);
  return isOpen ? parentPath : targetPath;
}

export function menuRouteKey({ tray, activeModuleId, activeRouteId }) {
  // Na Bandeja a coluna é por módulo, para sobreviver entre submenus;
  // no Clássico o flyout é por rota exata.
  return tray
    ? (activeModuleId ?? activeRouteId ?? "")
    : (activeRouteId ?? activeModuleId ?? "");
}

export function resolveModuleAutoDestination({ tray, desktop, origin, item, activeModuleId }) {
  // Só a Bandeja, só o desktop e só a troca de módulo pela barra superior.
  // O primeiro filho habilitado já chega filtrado por permissão do backend.
  if (!tray || !desktop || origin !== "menu") return null;
  if (!item?.children?.length || item.id === activeModuleId) return null;

  const child = item.children.find((candidate) => !candidate.disabled);
  return child ? { moduleId: item.id, child } : null;
}

export function resolveSelectedModuleId({ tray, open, moreId }) {
  // O azul é uma seleção única: segue o botão aberto na Bandeja, mesmo antes
  // de a rota mudar. No Clássico continua seguindo apenas a rota.
  if (!tray || !open || open.id === moreId) return null;
  return open.id;
}

export function resolveMenuOpen({ tray, manualOpen, items, activeModuleId, activeRouteId }) {
  const routeKey = menuRouteKey({ tray, activeModuleId, activeRouteId });
  if (manualOpen?.routeKey === routeKey) return manualOpen;
  if (!tray) return null;

  const module = items.find((item) => item.children?.length && item.id === activeModuleId);
  return module ? { id: module.id, source: "navigation", routeKey } : null;
}
