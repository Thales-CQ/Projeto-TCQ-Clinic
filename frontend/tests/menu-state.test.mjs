import assert from "node:assert/strict";
import test from "node:test";
import {
  menuRouteKey, resolveMenuOpen, resolveModuleAutoDestination,
  resolveSelectedModuleId, toggleMenuPath,
} from "../src/components/Menu/menuState.js";

test("opening a root submenu closes its open sibling", () => {
  const settings = toggleMenuPath([], [], "configuracoes");
  assert.deepEqual(settings, ["configuracoes"]);
  assert.deepEqual(toggleMenuPath(settings, [], "minha-conta"), ["minha-conta"]);
});

test("clicking an open root submenu closes it, including its descendants", () => {
  assert.deepEqual(toggleMenuPath(["configuracoes", "usuarios"], [], "configuracoes"), []);
  assert.deepEqual(toggleMenuPath(["minha-conta"], [], "minha-conta"), []);
});

test("nested submenus remain within one path and siblings replace each other", () => {
  const settings = ["configuracoes"];
  assert.deepEqual(toggleMenuPath(settings, settings, "usuarios"), ["configuracoes", "usuarios"]);
  assert.deepEqual(toggleMenuPath(["configuracoes", "usuarios"], settings, "perfis"), ["configuracoes", "perfis"]);
  assert.deepEqual(toggleMenuPath(["configuracoes", "usuarios"], ["configuracoes"], "usuarios"), settings);
});

const menuItems = [
  { id: "inicio", label: "Início" },
  {
    id: "pacientes",
    label: "Pacientes",
    children: [{ id: "pacientes-consultar" }, { id: "pacientes-cadastrar" }],
  },
  {
    id: "configuracoes",
    label: "Configurações",
    children: [{ id: "aparencia" }],
  },
];

const tray = { tray: true, items: menuItems };

test("a destination without submenus never inherits another module's column", () => {
  assert.equal(resolveMenuOpen({
    ...tray, manualOpen: null, activeModuleId: "inicio", activeRouteId: "inicio",
  }), null);

  assert.deepEqual(resolveMenuOpen({
    ...tray, manualOpen: null, activeModuleId: "pacientes", activeRouteId: "pacientes-consultar",
  }), { id: "pacientes", source: "navigation", routeKey: "pacientes" });

  assert.equal(resolveMenuOpen({
    ...tray, manualOpen: null, activeModuleId: "pacientes", activeRouteId: "pacientes-cadastrar",
  }).id, "pacientes");
});

test("a manual override cannot revive after navigation to another route", () => {
  const manual = { id: "configuracoes", source: "menu", routeKey: "pacientes" };

  assert.equal(resolveMenuOpen({
    ...tray, manualOpen: manual, activeModuleId: "pacientes", activeRouteId: "pacientes-consultar",
  }).id, "configuracoes");

  // Navegar limpa a abertura manual; a coluna volta a pertencer à rota atual.
  assert.equal(resolveMenuOpen({
    ...tray, manualOpen: null, activeModuleId: "inicio", activeRouteId: "inicio",
  }), null);
  assert.equal(resolveMenuOpen({
    ...tray, manualOpen: null, activeModuleId: "pacientes", activeRouteId: "pacientes-consultar",
  }).id, "pacientes");
});

test("the dark blue follows the selected button and leaves the previous one", () => {
  const moreId = "__more__";
  assert.equal(resolveSelectedModuleId({ tray: true, open: null, moreId }), null);
  assert.equal(resolveSelectedModuleId({
    tray: true, open: { id: "pacientes", source: "menu" }, moreId,
  }), "pacientes");
  assert.equal(resolveSelectedModuleId({
    tray: true, open: { id: "configuracoes", source: "menu" }, moreId,
  }), "configuracoes");
  assert.equal(resolveSelectedModuleId({
    tray: true, open: { id: moreId, source: "more" }, moreId,
  }), null);
  assert.equal(resolveSelectedModuleId({
    tray: false, open: { id: "pacientes", source: "menu" }, moreId,
  }), null);
});

test("tray desktop opens the first permitted submenu when the module changes", () => {
  assert.deepEqual(resolveModuleAutoDestination({
    tray: true, desktop: true, origin: "menu", item: menuItems[2], activeModuleId: "inicio",
  }), {
    moduleId: "configuracoes",
    child: { id: "aparencia" },
  });

  assert.equal(resolveModuleAutoDestination({
    tray: true, desktop: true, origin: "menu", item: menuItems[2], activeModuleId: "configuracoes",
  }), null);

  assert.equal(resolveModuleAutoDestination({
    tray: false, desktop: true, origin: "menu", item: menuItems[2], activeModuleId: "inicio",
  }), null);
  assert.equal(resolveModuleAutoDestination({
    tray: true, desktop: false, origin: "menu", item: menuItems[2], activeModuleId: "inicio",
  }), null);
  assert.equal(resolveModuleAutoDestination({
    tray: true, desktop: true, origin: "panel", item: menuItems[2], activeModuleId: "inicio",
  }), null);
});

test("a disabled first child does not receive the automatic selection", () => {
  const module = {
    id: "modulo",
    children: [{ id: "bloqueado", disabled: true }, { id: "liberado", routeId: "liberado" }],
  };
  assert.deepEqual(resolveModuleAutoDestination({
    tray: true, desktop: true, origin: "menu", item: module, activeModuleId: "inicio",
  }), { moduleId: "modulo", child: { id: "liberado", routeId: "liberado" } });
});

test("classic keeps the exact-route flyout key", () => {
  assert.equal(menuRouteKey({
    tray: false, activeModuleId: "pacientes", activeRouteId: "pacientes-consultar",
  }), "pacientes-consultar");
  assert.equal(menuRouteKey({
    tray: true, activeModuleId: "pacientes", activeRouteId: "pacientes-consultar",
  }), "pacientes");
});
