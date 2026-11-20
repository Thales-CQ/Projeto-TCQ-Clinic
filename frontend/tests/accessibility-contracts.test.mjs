import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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

test("responsive tables keep explicit ARIA table semantics", async () => {
  const [
    { default: PatientList },
    { default: UserList },
    { default: ProfileList },
  ] = await loadModules([
    "/src/features/patients/PatientListFeature.jsx",
    "/src/features/users/UserListFeature.jsx",
    "/src/features/profiles/ProfileListFeature.jsx",
  ]);

  const patient = { id: 1, full_name: "Ana Silva", is_active: true };
  const user = { id: 1, username: "ANA", full_name: "Ana Silva", is_active: true, profiles: [] };
  const profile = { id: 1, name: "Equipe", is_active: true };
  const render = (Component, props) => renderToStaticMarkup(createElement(Component, props));

  const cases = [
    [PatientList, { patients: [patient], loading: false, total: 1, perPage: 20, canEdit: false }],
    [UserList, { onFailure() {}, initialUsers: [user], initialLoading: false, canEdit: false }],
    [ProfileList, { onEdit() {}, initialProfiles: [profile], initialLoading: false, canEdit: false }],
  ];

  for (const [Component, props] of cases) {
    const html = render(Component, props);
    assert.match(html, /role="table"/);
    assert.equal((html.match(/role="rowgroup"/g) ?? []).length, 2);
    assert.match(html, /role="row"/);
    assert.match(html, /role="columnheader"/);
    assert.match(html, /role="cell"/);
  }
});

test("focused fields keep a high-contrast outline token", async () => {
  const paths = [
    "src/pages/Login/Login.css",
    "src/features/patients/styles/PatientForm.css",
    "src/features/patients/styles/PatientList.css",
    "src/features/users/styles/UserForm.css",
    "src/features/users/styles/UserList.css",
    "src/features/profiles/styles/Profiles.css",
    "src/components/PasswordForm/PasswordForm.css",
    "src/components/ProfileMultiSelect/ProfileMultiSelect.css",
  ];
  const css = await Promise.all(paths.map((path) => readFile(new URL(`../${path}`, import.meta.url), "utf8")));

  for (const source of css) {
    assert.match(source, /outline: var\(--focus-width\) solid var\(--color-focus\)/);
    assert.match(source, /outline-offset: var\(--focus-offset\)/);
  }
});
