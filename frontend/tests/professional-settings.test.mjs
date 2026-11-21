import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

import {
  canAccessDestination,
  navigationForUser,
  permissionForDestination,
  resolveDestination,
} from "../src/routes/navigation.js";

test("catalog and registration routes derive from their own permissions", () => {
  const cases = [
    ["#/profissionais/especialidades", "especialidades", "specialties.view"],
    ["#/configuracoes/profissoes", "profissoes", "professions.view"],
    ["#/configuracoes/catalogos", "catalogos", "reference_catalogs.view"],
  ];
  for (const [hash, id, permission] of cases) {
    const destination = resolveDestination(hash);
    assert.equal(destination.id, id, hash);
    assert.equal(permissionForDestination(destination), permission, hash);
    assert.equal(canAccessDestination(destination, { permissions: [] }), false, hash);
    assert.equal(canAccessDestination(destination, { permissions: [permission] }), true, hash);
  }

  const settingsDestination = resolveDestination("#/configuracoes/profissoes");
  assert.equal(canAccessDestination(settingsDestination, { permissions: ["system_settings.view"] }), true);
  assert.deepEqual(
    navigationForUser({ permissions: ["system_settings.view"] })
      .find((item) => item.id === "configuracoes").children.map((item) => item.routeId),
    ["aparencia", "profissoes"],
  );

  const user = {
    permissions: ["specialties.view", "professions.view", "reference_catalogs.view"],
  };
  assert.deepEqual(
    navigationForUser(user).find((item) => item.id === "profissionais").children
      .map((item) => item.routeId),
    ["especialidades"],
  );
  const settings = navigationForUser(user).find((item) => item.id === "configuracoes");
  assert.deepEqual(settings.children.map((item) => item.routeId), [
    "aparencia", "profissoes", "catalogos",
  ]);
});

test("catalog administration pages keep the established module structure", async () => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    cacheDir: "/tmp/clinica-vite-tests",
  });
  try {
    const [
      { AuthContext },
      { default: SpecialtiesFeature },
      { default: ProfessionalSettingsFeature },
      { default: ReferenceCatalogsFeature },
    ] = await Promise.all([
      vite.ssrLoadModule("/src/contexts/AuthContext.js"),
      vite.ssrLoadModule("/src/features/professionalSettings/SpecialtiesFeature.jsx"),
      vite.ssrLoadModule("/src/features/professionalSettings/ProfessionalSettingsFeature.jsx"),
      vite.ssrLoadModule("/src/features/professionalSettings/ReferenceCatalogsFeature.jsx"),
    ]);
    const value = {
      user: { id: 1, permissions: [] },
      permissions: [],
      hasPermission: (code) => code === "professions.view" || code === "system_settings.view",
      isAuthenticated: true,
      initialLoading: false,
      initialCheckFailed: false,
    };
    const render = (Component) => renderToStaticMarkup(createElement(AuthContext.Provider, {
      value,
    }, createElement(Component)));

    const specialties = render(SpecialtiesFeature);
    assert.match(specialties, /<h2 id="specialties-title">Especialidades<\/h2>/);
    assert.match(specialties, /Cadastre especialidades por profissão/);
    assert.match(specialties, /Carregando especialidades/);
    assert.doesNotMatch(specialties, /Nova especialidade<\/button>/);

    const professions = render(ProfessionalSettingsFeature);
    assert.match(professions, /<h2 id="professions-title">Profissões e registros<\/h2>/);
    assert.match(professions, /Medicina sempre exige registro/);
    assert.match(professions, /Carregando profissões/);

    const settingsOnly = renderToStaticMarkup(createElement(AuthContext.Provider, {
      value: { ...value, hasPermission: (code) => code === "system_settings.view" },
    }, createElement(ProfessionalSettingsFeature)));
    assert.match(settingsOnly, /Você possui acesso somente às configurações do sistema/);
    assert.doesNotMatch(settingsOnly, /Carregando profissões/);
    assert.match(settingsOnly, /Configurações gerais/);

    const catalogs = render(ReferenceCatalogsFeature);
    assert.match(catalogs, /<h2 id="catalogs-title">Catálogos de referência<\/h2>/);
    assert.match(catalogs, /divergências são exibidas para revisão, nunca sobrescritas/);
    assert.match(catalogs, /Carregando catálogos/);
  } finally {
    await vite.close();
  }
});
