import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import BrandMark from "../BrandMark/BrandMark";
import { guardedSetHash } from "../ConfirmDialog/unsavedGuard.js";
import MenuIcon from "../Menu/MenuIcon.jsx";
import ThemeToggle from "../ThemeToggle/ThemeToggle";
import { displayUserName } from "../../services/displayUserName";
import { accountNavigationItems } from "../../routes/navigation";
import {
  backToRoot, closeDrawer, openDrawer, openPanel,
  profileInitials, profileRole, resolvePanel, retreat,
} from "./mobileNavigationState";

const ACCOUNT_ID = "minha-conta";
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Exclusive to the second appearance on smartphones. Mounted by MainLayout
// only when the active skin is "tray"; CSS confines it to the mobile viewport.
export default function MobileNavigation({
  items = [], currentDestination, user, onLogout, operationLoading = false,
}) {
  const [state, setState] = useState(() => closeDrawer());
  const drawerRef = useRef(null);
  const drawerId = useId();
  const activeRouteId = currentDestination?.routeId ?? currentDestination?.id;
  const activeModuleId = currentDestination?.moduleId ?? currentDestination?.id;
  const displayName = displayUserName(user);
  const role = profileRole(user);
  const email = user?.email?.trim() || "";

  const categories = useMemo(() => [
    ...items,
    { id: ACCOUNT_ID, label: "Minha conta", icon: "account", children: accountNavigationItems },
  ], [items]);

  const panel = resolvePanel(categories, state.panel);

  useEffect(() => {
    if (!state.open) return undefined;

    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleNavigation() {
      setState(closeDrawer());
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setState((current) => retreat(current));
        return;
      }
      if (event.key !== "Tab") return;

      const focusables = Array.from(drawerRef.current?.querySelectorAll(FOCUSABLE) ?? []);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("hashchange", handleNavigation);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("hashchange", handleNavigation);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [state.open]);

  useEffect(() => {
    if (!state.open) return;
    const selector = state.panel ? ".mobile-nav__back" : ".mobile-nav__close";
    drawerRef.current?.querySelector(selector)?.focus();
  }, [state.open, state.panel]);

  useEffect(() => {
    // env(safe-area-inset-*) only reports real insets when the viewport covers
    // the notch. Scope that opt-in to the Bandeja shell and restore the meta on
    // unmount so the Clássico appearance keeps its original viewport.
    const viewport = document.querySelector('meta[name="viewport"]');
    if (!viewport) return undefined;
    const original = viewport.content;
    if (!original.includes("viewport-fit")) {
      viewport.content = `${original}, viewport-fit=cover`;
    }
    return () => {
      viewport.content = original;
    };
  }, []);

  function handleLogout() {
    setState(closeDrawer());
    onLogout?.();
  }

  function renderItem(item) {
    const hasChildren = Boolean(item.children?.length);
    const active = hasChildren
      ? state.panel === item.id || item.id === activeModuleId
      : (item.routeId ?? item.id) === activeRouteId || item.id === activeRouteId;
    const className = `mobile-nav__item-link${active ? " mobile-nav__item-link--active" : ""}`;
    const icon = <span className="mobile-nav__item-icon"><MenuIcon name={item.icon} /></span>;

    if (hasChildren) {
      return (
        <li key={item.id}>
          <button
            type="button"
            className={className}
            aria-expanded={state.panel === item.id}
            aria-haspopup="true"
            onClick={() => setState(openPanel(item.id))}
          >
            {icon}
            <span className="mobile-nav__item-label">{item.label}</span>
            <span className="mobile-nav__item-chevron" aria-hidden="true">
              <MenuIcon name="chevron" />
            </span>
          </button>
        </li>
      );
    }

    if (item.disabled) {
      return (
        <li key={item.id ?? item.routeId}>
          <button type="button" className={className} aria-disabled="true" disabled>
            {icon}
            <span className="mobile-nav__item-label">{item.label}</span>
          </button>
        </li>
      );
    }

    return (
      <li key={item.id ?? item.routeId}>
        <a
          className={className}
          href={item.href}
          aria-current={active ? "page" : undefined}
          onClick={(event) => {
            if (!item.href) return;
            event.preventDefault();
            setState(closeDrawer());
            void guardedSetHash(item.href);
          }}
        >
          {icon}
          <span className="mobile-nav__item-label">{item.label}</span>
        </a>
      </li>
    );
  }

  const shell = (
    <div className="mobile-nav" data-open={state.open}>
      <header className="mobile-nav__header">
        <button
          type="button"
          className="mobile-nav__trigger"
          aria-label="Abrir menu"
          aria-expanded={state.open}
          aria-controls={drawerId}
          onClick={() => setState(openDrawer())}
        >
          <MenuIcon name="menu" />
        </button>

        <div className="mobile-nav__brand">
          <span className="mobile-nav__brand-mark"><BrandMark /></span>
          <span className="mobile-nav__brand-name">TCQ Clinic</span>
        </div>

        <div className="mobile-nav__actions">
          <ThemeToggle />
        </div>

        <p className="mobile-nav__status mobile-nav__sr-only" role="status" aria-live="polite">
          {operationLoading ? "Aguarde, processando solicitação..." : ""}
        </p>
      </header>

      <div
        className="mobile-nav__backdrop"
        aria-hidden="true"
        onClick={() => setState(closeDrawer())}
      />

      <aside
        ref={drawerRef}
        id={drawerId}
        className="mobile-nav__drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu de navegação"
        aria-hidden={!state.open}
        inert={!state.open}
      >
        <div className="mobile-nav__bar">
          {panel ? (
            <button
              type="button"
              className="mobile-nav__bar-button mobile-nav__back"
              aria-label="Voltar ao menu"
              onClick={() => setState(backToRoot())}
            >
              <MenuIcon name="back" />
            </button>
          ) : (
            <span className="mobile-nav__bar-spacer" aria-hidden="true" />
          )}
          <h2 className="mobile-nav__title">{panel?.title ?? "Navegação"}</h2>
          <button
            type="button"
            className="mobile-nav__bar-button mobile-nav__close"
            aria-label="Fechar menu"
            onClick={() => setState(closeDrawer())}
          >
            <MenuIcon name="close" />
          </button>
        </div>

        {displayName && (
          <div className="mobile-nav__profile">
            <span className="mobile-nav__avatar" aria-hidden="true">{profileInitials(user)}</span>
            <div className="mobile-nav__profile-copy">
              <strong className="mobile-nav__profile-name">{displayName}</strong>
              {email && <span className="mobile-nav__profile-email">{email}</span>}
              {role && <span className="mobile-nav__profile-role">{role}</span>}
            </div>
          </div>
        )}

        <div className="mobile-nav__body" key={state.panel ?? "root"}>
          <nav aria-label={panel ? panel.title : "Menu principal"}>
            <ul className="mobile-nav__list">
              {(panel?.items ?? categories).map(renderItem)}
            </ul>
          </nav>
        </div>

        <footer className="mobile-nav__footer">
          <button
            type="button"
            className="mobile-nav__logout"
            disabled={operationLoading}
            onClick={handleLogout}
          >
            <MenuIcon name="logout" />
            Sair da conta
          </button>
        </footer>
      </aside>
    </div>
  );

  // A fixed header is only truly viewport-fixed when no ancestor creates a
  // containing block. Rendering the shell at the document root makes that
  // guarantee independent of transforms or filters on page-level wrappers.
  // The plain shell keeps server-side markup inspection working.
  return typeof document === "undefined" ? shell : createPortal(shell, document.body);
}
