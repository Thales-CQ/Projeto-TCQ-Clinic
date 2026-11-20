import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import {
  dismissToast,
  getToastSnapshot,
  pauseToast,
  resumeToast,
  showError,
  showSuccess,
} from "../src/components/Toast/toastState.js";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("every CRUD module sends a success toast for creation and update", async () => {
  const cases = [
    ["features/patients/hooks/usePatients.js", "Paciente"],
    ["features/users/hooks/useUsers.js", "Usuário"],
    ["features/profiles/hooks/useProfiles.js", "Perfil"],
    ["features/professionals/hooks/useProfessionals.js", "Profissional"],
  ];
  for (const [path, entity] of cases) {
    const code = await source(path);
    assert.match(code, new RegExp(`showSuccess\\([^;]*${entity} cadastrado com sucesso\\.`), path);
    assert.match(code, new RegExp(`showSuccess\\([^;]*${entity} atualizado com sucesso\\.`), path);
  }

  const password = await source("features/users/hooks/usePasswordForm.js");
  assert.match(password, /showSuccess\("Senha atualizada com sucesso\."\)/);
  const integration = await source("features/settings/IntegrationFeature.jsx");
  assert.match(integration, /showSuccess\("Configuração salva com sucesso\."\)/);
  assert.match(integration, /showSuccess\("Credencial salva com segurança\."\)/);
});

test("the toast store replaces messages, marks errors and supports dismissal", () => {
  try {
    showSuccess("Paciente cadastrado com sucesso.");
    assert.equal(getToastSnapshot().tone, "success");
    assert.equal(getToastSnapshot().message, "Paciente cadastrado com sucesso.");
    assert.equal(getToastSnapshot().paused, false);

    showError("Não foi possível salvar.");
    assert.equal(getToastSnapshot().tone, "error");
    assert.equal(getToastSnapshot().message, "Não foi possível salvar.");

    pauseToast();
    assert.equal(getToastSnapshot().paused, true);
    resumeToast();
    assert.equal(getToastSnapshot().paused, false);

    dismissToast();
    assert.equal(getToastSnapshot(), null);
  } finally {
    dismissToast();
  }
});

test("the toast is a centered, labelled status card with a close control", async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  let toastStore;
  try {
    const [{ default: Toast }, loadedToastStore] = await Promise.all([
      vite.ssrLoadModule("/src/components/Toast/Toast.jsx"),
      vite.ssrLoadModule("/src/components/Toast/toastState.js"),
    ]);
    toastStore = loadedToastStore;

    toastStore.showSuccess("Paciente cadastrado com sucesso.");
    const successHtml = renderToStaticMarkup(createElement(Toast));
    assert.match(successHtml, /class="toast-layer"/);
    assert.match(successHtml, /class="toast"/);
    assert.match(successHtml, /data-tone="success"/);
    assert.match(successHtml, /role="status"/);
    assert.match(successHtml, /aria-live="polite"/);
    assert.match(successHtml, /Paciente cadastrado com sucesso\./);
    assert.match(successHtml, /aria-label="Fechar aviso"/);
    assert.match(successHtml, /class="toast__duration"/);

    toastStore.showError("Não foi possível salvar.");
    const errorHtml = renderToStaticMarkup(createElement(Toast));
    assert.match(errorHtml, /data-tone="error"/);
    assert.match(errorHtml, /role="alert"/);
    assert.match(errorHtml, /Não foi possível salvar\./);
  } finally {
    toastStore?.dismissToast();
    await vite.close();
  }
});

test("route changes dismiss the previous toast and the app renders it globally", async () => {
  const app = await source("App.jsx");
  const main = await source("main.jsx");
  assert.match(main, /<Toast \/>/);

  for (const path of [
    "features/patients/hooks/usePatients.js",
    "features/users/hooks/useUsers.js",
    "features/profiles/hooks/useProfiles.js",
    "features/professionals/hooks/useProfessionals.js",
  ]) {
    const code = await source(path);
    assert.match(code, /dismissToast\(\)/, path);
    assert.match(code, /addEventListener\("hashchange"/, path);
  }

  assert.doesNotMatch(app, /<Users\s+key=\{destination\.routeId\}/);
  assert.doesNotMatch(app, /<Professionals\s+key=\{destination\.routeId\}/);
});

test("status changes route their result through the toast store", async () => {
  for (const path of [
    "features/patients/hooks/usePatientListStatus.js",
    "features/professionals/hooks/useProfessionalListStatus.js",
    "features/users/hooks/useUserList.js",
  ]) {
    const code = await source(path);
    assert.match(code, /showSuccess\(/, path);
    assert.match(code, /showError\(/, path);
  }
});
