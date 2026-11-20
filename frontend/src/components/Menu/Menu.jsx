import { useEffect, useId, useMemo, useRef, useState } from "react";
import { guardedSetHash } from "../ConfirmDialog/unsavedGuard.js";
import MenuIcon from "./MenuIcon.jsx";
import {
  menuRouteKey, resolveModuleAutoDestination, resolveMenuOpen, resolveSelectedModuleId,
} from "./menuState.js";
import "./Menu.css";

const MORE_ID = "__more__";

function isTray() {
  return typeof document !== "undefined" && document.documentElement.dataset.skin === "tray";
}

// A coluna persistente existe apenas no desktop da Bandeja (761px ou mais).
function isDesktop() {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(min-width: 761px)").matches;
}

export default function Menu({ items = [], currentDestination }) {
  // `source` separates the persistent desktop column from the submenu panel:
  // a destination keeps its column; the panel opens on demand.
  const [manualOpen, setManualOpen] = useState(null);
  const menuRef = useRef(null);
  const triggerRefs = useRef({});
  const menuPrefix = useId();
  const activeModuleId = currentDestination?.moduleId ?? currentDestination?.id;
  const activeRouteId = currentDestination?.routeId ?? currentDestination?.id;
  const tray = isTray();

  const routeKey = menuRouteKey({ tray, activeModuleId, activeRouteId });
  const open = useMemo(() => resolveMenuOpen({
    tray, manualOpen, items, activeModuleId, activeRouteId,
  }), [tray, manualOpen, items, activeModuleId, activeRouteId]);

  useEffect(() => {
    if (!open) return;
    if (isTray()) return;

    function closeOutside(event) {
      if (!menuRef.current?.contains(event.target)) setManualOpen(null);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);

  const panelModule = open && items.find((item) => item.id === open.id && item.children?.length);
  const isMoreOpen = open?.id === MORE_ID;
  const panelItems = isMoreOpen ? items : (panelModule?.children ?? []);
  const panelTitle = isMoreOpen ? "Mais" : (panelModule?.label ?? "");
  const titleId = panelItems.length ? `${menuPrefix}-panel-title` : undefined;
  const selectedModuleId = resolveSelectedModuleId({ tray, open, moreId: MORE_ID });

  function closeAndRestoreFocus() {
    if (open) triggerRefs.current[open.id]?.focus();
    setManualOpen(null);
  }

  // Navegar encerra a abertura manual. Sem isto, "Início" (sem submenu)
  // mantinha a coluna de outro módulo quando o link levava à rota atual.
  // Quando o destino tem submenu, a coluna já é ajustada aqui para não piscar.
  function handleNavigate(item) {
    if (!tray) {
      setManualOpen(null);
      return;
    }

    const moduleId = items.find((module) => module.children?.some(
      (child) => child.id === item.id || child.routeId === item.routeId,
    ))?.id ?? item.id;
    const target = items.find((module) => module.children?.length && module.id === moduleId);

    if (!target) {
      setManualOpen(null);
      return;
    }

    setManualOpen({
      id: target.id,
      source: "navigation",
      routeKey: menuRouteKey({
        tray, activeModuleId: target.id, activeRouteId: item.routeId ?? item.id,
      }),
    });
  }

  // Na Bandeja desktop, escolher outro módulo já abre o primeiro submenu
  // permitido e mostra a tela dele; a coluna não precisa de botão de fechar.
  function handleModuleClick(item, origin) {
    const destination = resolveModuleAutoDestination({
      tray, desktop: isDesktop(), origin, item, activeModuleId,
    });

    if (!destination) {
      toggle(item.id, origin === "panel" ? "shortcut" : "menu");
      return;
    }

    const { moduleId, child } = destination;
    if (typeof window !== "undefined" && child.href) {
      void guardedSetHash(child.href);
    }
    setManualOpen({
      id: moduleId,
      source: "navigation",
      routeKey: menuRouteKey({
        tray, activeModuleId: moduleId, activeRouteId: child.routeId ?? child.id,
      }),
    });
  }

  function handleKeyDown(event) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      closeAndRestoreFocus();
    }
  }

  function toggle(id, source) {
    if (open?.id === id) {
      // Na Bandeja a coluna do desktop é uma seleção persistente; só os
      // painéis abertos por clique fecham ao serem tocados de novo.
      if (source === "menu" && tray) return;
      setManualOpen(null);
      return;
    }
    setManualOpen({ id, source, routeKey });
  }

  function isCurrentItem(item) {
    return (item.routeId ?? item.id) === activeRouteId || item.id === activeRouteId;
  }

  return (
    <nav
      ref={menuRef}
      className="menu"
      aria-label="Navegação principal"
      onKeyDown={handleKeyDown}
    >
      <ul className="menu__list">
        {renderItems(items, "menu")}
      </ul>

      <section
        className={`menu__submenu-panel${isMoreOpen ? " menu__submenu-panel--all" : ""}`}
        id={`${menuPrefix}-submenu-panel`}
        data-source={open?.source}
        aria-labelledby={titleId}
        hidden={panelItems.length === 0}
      >
        {panelItems.length > 0 && (
          <>
            <div className="menu__sheet-head">
              {panelModule && (
                <button
                  type="button"
                  className="menu__sheet-nav"
                  aria-label="Voltar ao menu"
                  onClick={() => setManualOpen({ id: MORE_ID, source: "more", routeKey })}
                >
                  <MenuIcon name="back" />
                </button>
              )}
              <h2 id={titleId}>{panelTitle}</h2>
              <button
                type="button"
                className="menu__sheet-nav menu__sheet-nav--close"
                aria-label="Fechar menu"
                onClick={() => setManualOpen(null)}
              >
                <MenuIcon name="close" />
              </button>
            </div>
            <ul>{renderItems(panelItems, "panel")}</ul>
          </>
        )}
      </section>
    </nav>
  );

  function isOpenItem(id) {
    return open?.id === id;
  }

  function renderItems(menuItems, origin) {
    return menuItems.map((item) => {
      const openItem = isOpenItem(item.id);
      const active = item.children?.length
        ? (selectedModuleId ? selectedModuleId === item.id : item.id === activeModuleId)
        : (item.id === activeModuleId || item.pageId === currentDestination?.id);

      return (
        <li className="menu__item" key={item.routeId ?? item.id}>
          {item.children?.length ? (
            <>
              <button
                ref={(node) => { triggerRefs.current[item.id] = node; }}
                type="button"
                className={`menu__link${active ? " menu__link--active" : ""}${openItem ? " menu__link--open" : ""}`}
                aria-label={item.label}
                title={item.label}
                aria-expanded={openItem}
                aria-haspopup="true"
                aria-controls={`${menuPrefix}-desktop-${item.id} ${menuPrefix}-submenu-panel`}
                onClick={() => handleModuleClick(item, origin)}
              >
                <MenuIcon name={item.icon} />
                {item.label}
              </button>
              <ul
                id={`${menuPrefix}-desktop-${item.id}`}
                className="menu__submenu"
                aria-label={item.label}
                hidden={!openItem}
              >
                {renderItems(item.children, "submenu")}
              </ul>
            </>
          ) : item.disabled ? (
            <button
              type="button"
              className="menu__link menu__link--disabled"
              aria-label={item.label}
              title={item.label}
              aria-disabled="true"
              disabled
            >
              <MenuIcon name={item.icon} />
              {item.label}
            </button>
          ) : (
            <a
              className="menu__link"
              aria-label={item.label}
              title={item.label}
              href={item.href}
              aria-current={isCurrentItem(item) && !(origin === "menu" && selectedModuleId) ? "page" : undefined}
              onClick={(event) => {
                if (!item.href) return;
                event.preventDefault();
                handleNavigate(item);
                void guardedSetHash(item.href);
              }}
            >
              <MenuIcon name={item.icon} />
              {item.label}
            </a>
          )}
        </li>
      );
    });
  }
}
