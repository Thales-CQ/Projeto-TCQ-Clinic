import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");

test("appearance copy distinguishes the local template from the account theme", async () => {
  const appearance = await source("pages/Appearance/Appearance.jsx");
  assert.match(appearance, /o template fica neste navegador e o modo de cor fica salvo na sua conta/);
  assert.doesNotMatch(appearance, /não afeta dados nem permissões/);
});

test("reopening password reset discards feedback from the previous operation", async () => {
  const hook = await source("features/users/hooks/usePasswordForm.js");
  assert.match(hook, /function clearFeedback\(\) \{[\s\S]*?dismissToast\(\)/);
  assert.doesNotMatch(hook, /setSuccess\(/);
  assert.match(hook, /^  return \{\n    clearFeedback,/m);

  const feature = await source("features/users/UserEditFeature.jsx");
  assert.match(feature, /password\.clearFeedback\(\);\s*edit\.setResettingPassword\(true\)/);
  assert.match(feature, /password\.clearFeedback\(\);\s*edit\.cancelPasswordReset\(\)/);
});

test("the Administrator profile cannot be offered for deactivation", async () => {
  const hook = await source("features/profiles/hooks/useProfileForm.js");
  assert.match(hook, /const cannotDeactivateAdministrator = editing && administrator && isActive;/);
  assert.match(hook, /if \(!editing \|\| cannotDeactivateAdministrator\) return;/);

  const form = await source("features/profiles/components/ProfileForm.jsx");
  assert.match(form, /disabled=\{saving \|\| cannotDeactivateAdministrator\}/);
  assert.match(form, /O perfil Administrador não pode ser inativado\./);
});

test("deactivating an administrator warns that the last admin is protected", async () => {
  for (const path of [
    "features/users/hooks/useUserList.js",
    "features/users/hooks/useUserEdit.js",
  ]) {
    const code = await source(path);
    assert.match(code, /Se este for o último administrador ativo, a alteração será recusada\./, path);
    assert.doesNotMatch(code, /sessões ativas serão encerradas/, path);
    assert.match(code, /sessões ativas deixarão de ser aceitas no próximo acesso/, path);
  }
});

test("status confirmations do not promise unimplemented clinical flows", async () => {
  for (const path of [
    "features/patients/hooks/usePatientListStatus.js",
    "features/patients/hooks/usePatientEdit.js",
    "features/professionals/hooks/useProfessionalListStatus.js",
  ]) {
    const code = await source(path);
    assert.doesNotMatch(code, /novos atendimentos|novos fluxos clínicos/, path);
    assert.match(code, /voltará a constar como ativo no sistema/, path);
    assert.match(code, /ficará inativo no sistema/, path);
  }
});
