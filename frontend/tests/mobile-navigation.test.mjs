import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  CLOSED_DRAWER, backToRoot, closeDrawer, openDrawer, openPanel,
  profileInitials, profileRole, resolvePanel, retreat,
} from "../src/components/MobileNavigation/mobileNavigationState.js";
import { accountNavigationItems, navigationForUser, resolveDestination } from "../src/routes/navigation.js";

const permissions = [
  "patients.view", "patients.create", "users.view", "users.create",
  "users.assign_profiles", "profiles.view", "profiles.create", "integrations.cep.view",
];
const user = {
  full_name: "Ana Souza",
  username: "ana",
  email: "ana@example.com",
  profiles: [{ name: "Recepcionista" }],
  permissions,
};

async function loadModules(paths) {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    cacheDir: "/tmp/clinica-vite-tests",
  });
  try {
    return await Promise.all(paths.map((path) => vite.ssrLoadModule(path)));
  } finally {
    await vite.close();
  }
}

let mobileModules;
function loadMobileModules() {
  if (!mobileModules) {
    mobileModules = loadModules([
      "/src/components/MobileNavigation/MobileNavigation.jsx",
      "/src/contexts/ThemeContext.js",
    ]);
  }
  return mobileModules;
}

function themeValue() {
  return {
    skin: "tray",
    theme: "light",
    setTheme() {},
    toggleTheme() {},
    themeValues: { LIGHT: "light", DARK: "dark" },
    visualThemes: [],
    themeUpdating: false,
  };
}

async function renderMobile(props = {}) {
  const [{ default: MobileNavigation }, { ThemeContext }] = await loadMobileModules();
  return renderToStaticMarkup(createElement(
    ThemeContext.Provider,
    { value: themeValue() },
    createElement(MobileNavigation, {
      items: navigationForUser(user),
      currentDestination: resolveDestination("#/inicio"),
      user,
      onLogout() {},
      ...props,
    }),
  ));
}

test("the drawer keeps a single level and Escape steps back before closing", () => {
  assert.deepEqual(closeDrawer(), CLOSED_DRAWER);
  assert.deepEqual(openDrawer(), { open: true, panel: null });
  assert.deepEqual(openPanel("configuracoes"), { open: true, panel: "configuracoes" });
  assert.deepEqual(backToRoot(), { open: true, panel: null });
  assert.deepEqual(retreat(openPanel("pacientes")), { open: true, panel: null });
  assert.deepEqual(retreat(openDrawer()), CLOSED_DRAWER);
  assert.deepEqual(retreat(null), CLOSED_DRAWER);

  const items = [
    { id: "pacientes", label: "Pacientes", children: [{ id: "consultar", label: "Consultar" }] },
  ];
  assert.deepEqual(resolvePanel(items, null), null);
  assert.deepEqual(resolvePanel(items, "inexistente"), null);
  assert.deepEqual(resolvePanel(items, "pacientes"), {
    title: "Pacientes",
    items: [{ id: "consultar", label: "Consultar" }],
  });
});

test("the drawer profile uses only real authenticated user data", () => {
  assert.equal(profileInitials(user), "AS");
  assert.equal(profileInitials({ username: "thales" }), "TH");
  assert.equal(profileInitials(null), "?");
  assert.equal(profileRole(user), "Recepcionista");
  assert.equal(profileRole({ is_admin: true }), "Administrador");
  assert.equal(profileRole({ profiles: [] }), "");
});

test("the mobile header and drawer expose every existing destination", async () => {
  const html = await renderMobile();

  assert.match(html, /aria-label="Abrir menu"/);
  assert.doesNotMatch(html, /mobile-nav__dots/);
  assert.match(html, /mobile-nav__trigger[\s\S]{0,400}?M4 7h16M4 12h16M4 17h16/);
  assert.match(html, /aria-expanded="false"[^>]*aria-controls=/);
  assert.match(html, />TCQ Clinic<\/span>/);
  assert.match(html, /aria-label="Tema escuro"/);
  assert.match(html, /Ana Souza/);
  assert.match(html, /ana@example\.com/);
  assert.match(html, /Recepcionista/);
  assert.match(html, /aria-label="Fechar menu"/);
  assert.match(html, /Sair da conta/);
  assert.match(html, /aria-label="Menu principal"/);

  for (const label of ["Início", "Pacientes", "Configurações", "Minha conta"]) {
    assert.ok(html.includes(`>${label}<`), `missing root destination: ${label}`);
  }
  // Três categorias com submenu + o botão que abre o drawer.
  assert.equal((html.match(/aria-expanded="false"/g) ?? []).length, 4);
  assert.equal((html.match(/mobile-nav__item-chevron/g) ?? []).length, 3);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-hidden="true"/);

  const onRoute = await renderMobile({
    currentDestination: resolveDestination("#/pacientes/consultar"),
  });
  assert.match(
    onRoute,
    /mobile-nav__item-link--active" aria-expanded="false"[^>]*>[\s\S]*?<span class="mobile-nav__item-label">Pacientes<\/span>/,
  );
});

test("account routes are shared between the router and the drawer", () => {
  assert.deepEqual(accountNavigationItems.map((item) => item.href), [
    "#/minha-conta", "#/alterar-senha",
  ]);
  assert.equal(resolveDestination("#/minha-conta").routeId, "meu-perfil");
  assert.equal(resolveDestination("#/alterar-senha").routeId, "alterar-senha");
  assert.equal(accountNavigationItems[0].icon, "profile");
  assert.equal(accountNavigationItems[1].icon, "key");
});

test("the new layer touches only the second skin on smartphone widths", async () => {
  const [css, trayCss, main, layout, source, indexHtml] = await Promise.all([
    readFile(new URL("../src/styles/skin-tray-mobile.css", import.meta.url), "utf8"),
    readFile(new URL("../src/styles/skin-tray.css", import.meta.url), "utf8"),
    readFile(new URL("../src/main.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/layouts/MainLayout/MainLayout.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/MobileNavigation/MobileNavigation.jsx", import.meta.url), "utf8"),
    readFile(new URL("../index.html", import.meta.url), "utf8"),
  ]);

  assert.doesNotMatch(css, /:root\s*\{/);
  assert.match(css, /:root\[data-skin="tray"\]/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(css, /@media \(min-width: 761px\)/);
  assert.match(css, /:root\[data-skin="tray"] \.header,\s*:root\[data-skin="tray"] \.menu \{\s*display: none;/s);
  assert.match(css, /width: min\(86vw, 22rem\)/);
  assert.match(css, /transform: translateX\(-102%\)/);
  assert.match(css, /env\(safe-area-inset-top, 0px\)/);
  assert.match(css, /env\(safe-area-inset-bottom, 0px\)/);
  assert.match(css, /overscroll-behavior: contain/);
  assert.doesNotMatch(css, /inset:/);
  assert.match(css, /\.mobile-nav__header \{\s*position: fixed;\s*top: 0;[\s\S]*?left: 0;/);
  assert.match(css, /mobile-nav-panel-in/);
  assert.doesNotMatch(css, /mobile-nav__dots/);
  assert.match(css, /\.mobile-nav__trigger \.menu__icon/);
  assert.match(css, /\.mobile-nav__trigger \{[\s\S]*?color: var\(--color-on-primary\);\s*background: linear-gradient\(145deg, var\(--color-primary\), var\(--color-primary-hover\)\);/);
  assert.match(css, /\.mobile-nav__back \{\s*color: var\(--color-on-primary\);\s*background: var\(--color-primary\);/);
  assert.match(css, /\.mobile-nav__close \{[\s\S]*?color: var\(--color-on-action-neutral\);\s*background: var\(--color-action-neutral\);/);
  assert.match(css, /\.mobile-nav__close:hover \{[\s\S]*?background: var\(--color-action-neutral-hover\);/);
  // A camada mobile só dimensiona o botão: cores e ícones vêm do componente
  // compartilhado, iguais em todas as aparências.
  assert.match(css, /\.mobile-nav__actions \.theme-toggle \{[^}]*width: var\(--control-height\);/s);
  assert.doesNotMatch(css, /mobile-nav__actions \.theme-toggle\[data-next-theme/);
  assert.doesNotMatch(trayCss, /inset:/);
  assert.doesNotMatch(trayCss, /tray-content-enter[^;]*\bboth\b/);
  assert.match(css, /--tray-mobile-header-safe-top:\s*max\(var\(--space-2\), env\(safe-area-inset-top, 0px\)\)/);
  assert.match(css, /padding: var\(--tray-mobile-header-safe-top\) var\(--page-padding\) var\(--space-2\)/);
  assert.match(css, /padding-top: calc\(var\(--tray-mobile-header-height\) \+ var\(--space-3\)\)/);

  assert.ok(main.indexOf("skin-tray.css") < main.indexOf("skin-tray-mobile.css"));
  assert.match(layout, /skin === "tray"/);
  assert.match(layout, /<MobileNavigation/);
  assert.match(source, /inert=\{!state\.open\}/);
  assert.match(source, /document\.body\.style\.overflow = "hidden"/);
  assert.match(source, /aria-label="Voltar ao menu"/);
  assert.match(source, /onLogout\?\.\(\)/);
  assert.match(source, /hashchange/);
  assert.match(source, /createPortal\(/);
  assert.match(source, /document\.body/);
  assert.match(source, /viewport-fit=cover/);
  assert.doesNotMatch(indexHtml, /viewport-fit/);
});
