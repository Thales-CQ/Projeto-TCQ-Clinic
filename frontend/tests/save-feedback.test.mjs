import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("every CRUD module confirms creation and update", async () => {
  const cases = [
    ["features/patients/hooks/usePatients.js", "Paciente"],
    ["features/users/hooks/useUsers.js", "Usuário"],
    ["features/profiles/hooks/useProfiles.js", "Perfil"],
    ["features/professionals/hooks/useProfessionals.js", "Profissional"],
  ];
  for (const [path, entity] of cases) {
    const code = await source(path);
    assert.match(code, new RegExp(`${entity} cadastrado com sucesso\\.`), path);
    assert.match(code, new RegExp(`${entity} atualizado com sucesso\\.`), path);
  }
});

test("post-save confirmations are visible in the patient and professional lists", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const { default: PatientList } = await vite.ssrLoadModule("/src/features/patients/components/PatientList.jsx");
    const patientHtml = renderToStaticMarkup(createElement(PatientList, {
      patients: [], loading: false, error: "", message: "Paciente cadastrado com sucesso.",
      page: 1, total: 0, perPage: 20, search: "", onSearchChange() {}, onPageChange() {},
      tableContent: null,
    }));
    assert.match(patientHtml, /Paciente cadastrado com sucesso\./);
    assert.match(patientHtml, /patient-list__message--success/);
    assert.match(patientHtml, /role="status"/);

    const { default: ProfessionalList } = await vite.ssrLoadModule("/src/features/professionals/components/ProfessionalList.jsx");
    const professionalHtml = renderToStaticMarkup(createElement(ProfessionalList, {
      loading: false, error: "", message: "Profissional atualizado com sucesso.",
      page: 1, total: 0, perPage: 20, search: "", onSearchChange() {}, onPageChange() {},
      tableContent: null,
    }));
    assert.match(professionalHtml, /Profissional atualizado com sucesso\./);
    assert.match(professionalHtml, /professionals__success/);
    assert.match(professionalHtml, /role="status"/);
  } finally {
    await vite.close();
  }
});

test("route changes keep the new confirmation and clear it on the next form", async () => {
  const app = await source("App.jsx");
  assert.doesNotMatch(app, /<Users\s+key=\{destination\.routeId\}/);
  assert.doesNotMatch(app, /<Professionals\s+key=\{destination\.routeId\}/);

  for (const path of [
    "features/patients/hooks/usePatients.js",
    "features/users/hooks/useUsers.js",
    "features/profiles/hooks/useProfiles.js",
    "features/professionals/hooks/useProfessionals.js",
  ]) {
    const code = await source(path);
    assert.match(code, /addEventListener\("hashchange"/, path);
    assert.match(code, /setMessage\(""\)/, path);
  }

  const professionals = await source("features/professionals/hooks/useProfessionals.js");
  assert.match(professionals, /onCancel: backToList/);
  assert.match(professionals, /onSaved: handleSaved/);
});
