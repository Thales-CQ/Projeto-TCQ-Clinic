import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readdir } from "node:fs/promises";
import test from "node:test";

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

async function allSourceFiles(directory) {
  const entries = await readdir(new URL(`../${directory}`, import.meta.url), { recursive: true });
  return entries.filter((entry) => /\.(jsx?|mjs)$/.test(entry));
}

test("no native confirmation dialogs remain in the application", async () => {
  const files = await allSourceFiles("src");
  for (const file of files) {
    const code = await source(`src/${file}`);
    assert.doesNotMatch(code, /window\.confirm\s*\(/, `${file} still uses window.confirm`);
  }
});

test("status hooks request the shared in-app confirmation", async () => {
  const paths = [
    "src/features/patients/hooks/usePatientListStatus.js",
    "src/features/patients/hooks/usePatientEdit.js",
    "src/features/users/hooks/useUserList.js",
    "src/features/users/hooks/useUserEdit.js",
    "src/features/profiles/hooks/useProfileForm.js",
  ];
  for (const path of paths) {
    const code = await source(path);
    assert.match(code, /requestConfirmation\(\{/, `${path} must use the shared dialog`);
    assert.match(code, /confirmLabel:/, `${path} must name the confirmed action`);
    assert.match(code, /description:/, `${path} must explain the impact`);
  }
});

test("confirmation dialog is modal, labelled and keyboard dismissible", async () => {
  const code = await source("src/components/ConfirmDialog/ConfirmDialog.jsx");
  assert.match(code, /role="dialog"/);
  assert.match(code, /aria-modal="true"/);
  assert.match(code, /aria-labelledby=\{titleId\}/);
  assert.match(code, /aria-describedby=\{descriptionId\}/);
  assert.match(code, /event\.key === "Escape"/);
  assert.match(code, /settleConfirmation\(false\)/);
  assert.match(code, /event\.key !== "Tab"/);
  assert.match(code, /previouslyFocused\?\.focus\?\.\(\)/);
});

test("discard confirmation uses a red leave action and a green keep-editing action", async () => {
  const css = await source("src/components/ConfirmDialog/ConfirmDialog.css");
  assert.match(css, /\.confirm-dialog\[data-tone="danger"\] \.button\.confirm-dialog__confirm\s*\{[^}]*background: var\(--color-danger\)/);
  assert.match(css, /\.confirm-dialog\[data-tone="danger"\] \.button\.confirm-dialog__confirm:hover:not\(:disabled\)[^}]*background: var\(--color-action-danger-hover\)/);
  assert.match(css, /\.confirm-dialog\[data-tone="danger"\] \.button\.confirm-dialog__cancel\s*\{[^}]*background: var\(--color-action-confirm\)/);
  assert.match(css, /\.confirm-dialog\[data-tone="danger"\] \.button\.confirm-dialog__cancel:hover:not\(:disabled\)[^}]*color: var\(--color-on-action-confirm\)/);

  const guard = await source("src/components/ConfirmDialog/unsavedGuard.js");
  assert.match(guard, /confirmLabel: "Sair sem salvar"/);
  assert.match(guard, /cancelLabel: "Continuar editando"/);
  assert.match(guard, /tone: "danger"/);
});

test("unsaved guard intercepts hash links before the router sees them", async () => {
  const code = await source("src/components/ConfirmDialog/unsavedGuard.js");
  assert.match(code, /document\.addEventListener\("click", handleClick, true\)/);
  assert.match(code, /closest\('a\[href\^="#"]'\)/);
  assert.match(code, /event\.preventDefault\(\)/);
  assert.match(code, /window\.addEventListener\("beforeunload", handleBeforeUnload\)/);
  assert.match(code, /tone: "danger"/);

  const navigation = await source("src/hooks/useNavigation.js");
  assert.match(navigation, /guardedSetHash\(destination\.href\)/);

  const menu = await source("src/components/Menu/Menu.jsx");
  assert.match(menu, /guardedSetHash\(child\.href\)/);
});

test("home and other leaf menu links navigate through the unsaved guard", async () => {
  const menu = await source("src/components/Menu/Menu.jsx");
  assert.match(menu, /event\.preventDefault\(\);[\s\S]*?guardedSetHash\(item\.href\)/);

  const mobile = await source("src/components/MobileNavigation/MobileNavigation.jsx");
  assert.match(mobile, /guardedSetHash/);
  assert.match(mobile, /event\.preventDefault\(\);[\s\S]*?guardedSetHash\(item\.href\)/);

  const navigation = await source("src/routes/navigation.js");
  assert.match(navigation, /id: "inicio", label: "Início", icon: "home", href: "#\/inicio"/);
});

test("explicit cancel asks before discarding and clears the guard only on confirmation", async () => {
  const guard = await source("src/components/ConfirmDialog/unsavedGuard.js");
  const discard = guard.slice(guard.indexOf("export async function confirmDiscard"));
  assert.match(discard, /await confirmLeave\(\)/);
  assert.match(discard, /clearUnsaved\(\)/);
  assert.match(discard, /onDiscard\?\.\(\)/);
  assert.ok(discard.indexOf("await confirmLeave()") < discard.indexOf("clearUnsaved()"));

  const hook = await source("src/hooks/useUnsavedChanges.js");
  assert.match(hook, /confirmDiscard/);
});

test("forms mark edits dirty and clear the guard on cancel or save", async () => {
  const forms = [
    "src/features/patients/components/PatientForm.jsx",
    "src/features/users/components/UserForm.jsx",
    "src/features/profiles/components/ProfileForm.jsx",
    "src/features/professionals/components/ProfessionalForm.jsx",
  ];
  for (const path of forms) {
    const code = await source(path);
    assert.match(code, /useUnsavedChanges\(\)/, `${path} must use the guard hook`);
    assert.match(code, /onChange=\{markUnsaved\}/, `${path} must mark edits`);
    assert.match(code, /confirmDiscard\(onCancel\)/, `${path} must confirm before cancel`);
  }

  const hooks = [
    "src/features/patients/hooks/usePatientEdit.js",
    "src/features/users/hooks/useUserEdit.js",
    "src/features/profiles/hooks/useProfileForm.js",
    "src/features/professionals/hooks/useProfessionalForm.js",
    "src/features/patients/hooks/usePatientForm.js",
    "src/features/users/hooks/useUserForm.js",
  ];
  for (const path of hooks) {
    const code = await source(path);
    assert.match(code, /clearUnsaved\(\)/, `${path} must clear after saving`);
  }
});

test("create hooks clear the guard before navigating away from a saved record", async () => {
  const createPaths = [
    ["src/features/patients/hooks/usePatientForm.js", "onCreated(data.patient)"],
    ["src/features/users/hooks/useUserForm.js", "onSaved(result.user)"],
    ["src/features/profiles/hooks/useProfileForm.js", "onSaved()"],
    ["src/features/professionals/hooks/useProfessionalForm.js", "onSaved(result.professional)"],
  ];
  for (const [path, navigationCall] of createPaths) {
    const code = await source(path);
    const clearIndex = code.indexOf("clearUnsaved()");
    const navigationIndex = code.indexOf(navigationCall);
    assert.ok(clearIndex >= 0, `${path} must clear the guard after a successful create`);
    assert.ok(navigationIndex > clearIndex,
      `${path} must clear the guard before the post-save navigation`);
  }
});
