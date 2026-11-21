import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

import {
  normalizeRegistrationNumber,
  qualificationLabel,
  userOptionLabel,
  validateProfessionalForm,
  validateProfessionalPhone,
  validateQualification,
  validateRegistrationNumber,
} from "../src/features/professionals/state/professionalForm.js";
import { groupedPermissions } from "../src/features/profiles/state/permissionCatalog.js";
import {
  canAccessDestination,
  navigationForUser,
  permissionForDestination,
  resolveDestination,
} from "../src/routes/navigation.js";

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test("professional form validation mirrors the API contract", () => {
  assert.equal(normalizeRegistrationNumber("  crm/sp   12345 "), "CRM/SP 12345");
  assert.equal(validateRegistrationNumber("coren-sp 9876"), "COREN-SP 9876");
  assert.equal(validateRegistrationNumber("", { required: false }), null);
  assert.throws(() => validateRegistrationNumber("   "), /registro profissional/);
  assert.throws(() => validateRegistrationNumber("registro#$"), /inválidos/);
  assert.throws(() => validateRegistrationNumber("x".repeat(41)), /40 caracteres/);

  assert.equal(validateProfessionalPhone("(11) 98888-7777"), "11988887777");
  assert.equal(validateProfessionalPhone(""), null);
  assert.throws(() => validateProfessionalPhone("123"), /10 ou 11/);
  assert.throws(() => validateProfessionalPhone("abc12345678"), /inválidos/);

  const result = validateProfessionalForm({
    profession_id: "2",
    registration_number: "",
    full_name: "Ana Silva",
    phone: "(11) 98888-7777",
    email: "Ana@Example.com",
    user_id: "3",
    is_active: true,
    qualifications: [{
      specialty_id: "7",
      registration_body_id: "4",
      registration_number: " crp/sp 123 ",
      uf: " sp ",
      issue_date: "2020-01-15",
      valid_until: "",
      is_primary: true,
    }],
  }, { includeStatus: true });
  assert.deepEqual(result.errors, {});
  assert.deepEqual(result.payload, {
    profession_id: 2,
    registration_number: null,
    full_name: "Ana Silva",
    phone: "11988887777",
    email: "ana@example.com",
    user_id: 3,
    qualifications: [{
      specialty_id: 7,
      registration_body_id: 4,
      registration_number: "CRP/SP 123",
      uf: "SP",
      issue_date: "2020-01-15",
      valid_until: null,
      is_primary: true,
    }],
    is_active: true,
  });

  const invalid = validateProfessionalForm({
    profession_id: "", full_name: "Ana", phone: "123",
    email: "invalido", user_id: "x",
    qualifications: [
      { specialty_id: "7", registration_body_id: "4", registration_number: "" },
      { specialty_id: "7", uf: "SPP" },
    ],
  });
  assert.deepEqual(Object.keys(invalid.errors), [
    "profession_id", "full_name", "phone", "email", "user_id",
    "qualifications.0.registration_number", "qualifications.1.uf", "qualifications.1.specialty_id",
  ]);
  assert.equal(Object.hasOwn(invalid.payload, "is_active"), false);

  const missingRegistration = validateProfessionalForm({
    profession_id: "1", full_name: "Ana Silva", qualifications: [],
  }, { registrationRequired: true });
  assert.match(missingRegistration.errors.qualifications, /pelo menos uma qualificação/);
  assert.equal(missingRegistration.errors.registration_number, undefined);

  assert.match(validateQualification({
    specialty_id: "7", issue_date: "2026-02-30",
  }).errors.issue_date, /data válida/);
  assert.match(validateQualification({
    specialty_id: "7", issue_date: "2026-05-10", valid_until: "2026-05-01",
  }).errors.valid_until, /não pode ser anterior/);

  const qualification = validateQualification({
    specialty_id: "7", registration_body_id: "", registration_number: "crm 1", uf: "rj",
  });
  assert.deepEqual(qualification.errors, {});
  assert.equal(qualification.normalized.registration_number, "CRM 1");
  assert.equal(qualification.normalized.uf, "RJ");
  assert.equal(qualificationLabel({
    specialty: { name: "Cardiologia" }, registration_body: { code: "CRM" },
    registration_number: "12345",
  }), "Cardiologia — CRM 12345");
});

test("user options avoid repeating an identical name and username", () => {
  assert.equal(userOptionLabel({ id: 1, full_name: "Ana Silva", username: "ana" }), "Ana Silva (ana)");
  assert.equal(userOptionLabel({ id: 2, full_name: "Ana", username: "ana" }), "Ana");
  assert.equal(userOptionLabel({ id: 3, username: "joao" }), "joao");
});

test("professional API preserves pagination, search, CSRF and write contracts", async () => {
  const api = await import("../src/services/api.js?professionals-contract");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path, options = {}) => {
    calls.push({ path, options });
    if (path.endsWith("/auth/me")) {
      return response(200, { csrf_token: "professional-csrf", user: { id: 1 } });
    }
    if (path.endsWith("/status")) return response(200, { professional: { id: 8, is_active: false } });
    if (path.includes("?")) return response(200, { professionals: [], total: 0 });
    if (path.endsWith("/assignable-users")) return response(200, { users: [{ id: 4 }] });
    if (path.endsWith("/professionals/8")) return response(200, { professional: { id: 8 } });
    return response(201, { professional: { id: 9 } });
  };

  try {
    await api.getProfessionals(3, 20, "  Ana Silva  ");
    await api.getProfessionals(1, 20, "   ");
    await api.getProfessional(8);
    await api.getAssignableUsers();
    await api.createProfessional({ registration_number: "CRM/SP 1", full_name: "Ana Silva" });
    await api.updateProfessional(8, { full_name: "Ana Maria Silva" });
    await api.updateProfessionalStatus(8, false);

    assert.equal(calls[0].path, "/api/v1/professionals?page=3&per_page=20&search=Ana+Silva");
    assert.equal(calls[0].options.cache, "no-store");
    assert.equal(calls[1].path, "/api/v1/professionals?page=1&per_page=20");
    assert.equal(calls[2].path, "/api/v1/professionals/8");
    assert.equal(calls[3].path, "/api/v1/professionals/assignable-users");

    assert.deepEqual(calls.slice(5).map(({ path, options }) => [
      path, options.method, JSON.parse(options.body), options.headers["X-CSRF-Token"], options.credentials,
    ]), [
      ["/api/v1/professionals", "POST", { registration_number: "CRM/SP 1", full_name: "Ana Silva" },
        "professional-csrf", "same-origin"],
      ["/api/v1/professionals/8", "PATCH", { full_name: "Ana Maria Silva" },
        "professional-csrf", "same-origin"],
      ["/api/v1/professionals/8/status", "PATCH", { is_active: false },
        "professional-csrf", "same-origin"],
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("professional routes and navigation derive from their own permissions", () => {
  const list = resolveDestination("#/profissionais/consultar");
  const create = resolveDestination("#/profissionais/cadastrar");
  assert.equal(resolveDestination("#/profissionais").routeId, "profissionais-consultar");
  assert.equal(list.id, "profissionais");
  assert.equal(create.view, "cadastrar");
  assert.equal(permissionForDestination(list), "professionals.view");
  assert.equal(permissionForDestination(create), "professionals.create");

  assert.equal(canAccessDestination(list, { permissions: ["professionals.create"] }), false);
  assert.equal(canAccessDestination(list, { permissions: ["professionals.view"] }), true);
  assert.equal(canAccessDestination(create, { permissions: ["professionals.create"] }), false);
  assert.equal(canAccessDestination(create, { permissions: ["professionals.view"] }), false);
  assert.equal(canAccessDestination(create, {
    permissions: ["professionals.view", "professionals.create"],
  }), true);

  const visible = navigationForUser({ permissions: ["professionals.view", "professionals.create"] })
    .find((item) => item.id === "profissionais");
  assert.deepEqual(visible.children.map((item) => item.routeId), [
    "profissionais-consultar", "profissionais-cadastrar",
  ]);
  assert.equal(navigationForUser({ permissions: ["professionals.create"] })
    .some((item) => item.id === "profissionais"), false);
  assert.equal(navigationForUser({ permissions: ["professionals.update"] })
    .some((item) => item.id === "profissionais"), false);
});

test("professional permissions appear as their own catalog group", () => {
  const catalog = [
    { id: 18, code: "professionals.view", description: "Consultar profissionais" },
    { id: 19, code: "professionals.create", description: "Cadastrar profissionais" },
    { id: 20, code: "professionals.update", description: "Editar profissionais" },
    { id: 21, code: "professionals.change_status", description: "Alterar status de profissionais" },
  ];
  const groups = groupedPermissions(catalog);
  assert.deepEqual(groups.map((group) => group.label), ["Profissionais"]);
  assert.deepEqual(groups[0].permissions.map(({ code, id }) => [code, id]), [
    ["professionals.view", 18],
    ["professionals.create", 19],
    ["professionals.update", 20],
    ["professionals.change_status", 21],
  ]);
});

test("professional list and form use the established module structure", async () => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    cacheDir: "/tmp/clinica-vite-tests",
  });
  try {
    const [
      { default: ProfessionalList },
      { default: ProfessionalForm },
      { default: Professionals },
      { reindexFieldErrors, reindexVerificationErrors },
    ] = await Promise.all([
      vite.ssrLoadModule("/src/features/professionals/components/ProfessionalList.jsx"),
      vite.ssrLoadModule("/src/features/professionals/components/ProfessionalForm.jsx"),
      vite.ssrLoadModule("/src/features/professionals/components/Professionals.jsx"),
      vite.ssrLoadModule("/src/features/professionals/hooks/useProfessionalForm.js"),
    ]);

    assert.deepEqual(reindexFieldErrors({
      "qualifications.0.specialty_id": "primeira",
      "qualifications.1.uf": "removida",
      "qualifications.2.registration_number": "terceira",
      full_name: "Ana Silva",
    }, 1), {
      "qualifications.0.specialty_id": "primeira",
      "qualifications.1.registration_number": "terceira",
      full_name: "Ana Silva",
    });
    assert.deepEqual(reindexVerificationErrors({
      0: { verification_status: "ok" },
      1: { evidence_note: "removida" },
      2: { verification_status: "pendente" },
    }, 1), {
      0: { verification_status: "ok" },
      1: { verification_status: "pendente" },
    });

    const listMarkup = renderToStaticMarkup(createElement(ProfessionalList, {
      loading: false, error: "", page: 2, total: 25, perPage: 20, search: "ana",
      onSearchChange() {}, onPageChange() {}, status: {},
      tableContent: createElement("div", { className: "test-table" }, "tabela"),
    }));
    assert.match(listMarkup, /<h2 id="professionals-title">Consultar profissionais<\/h2>/);
    assert.match(listMarkup, /Pesquisar profissional/);
    assert.match(listMarkup, /25 resultados/);
    assert.match(listMarkup, /Página 2 de 2/);
    assert.match(listMarkup, /class="test-table"/);

    const baseForm = {
      addQualification() {}, bodies: [{ id: 4, code: "CRP", uf: "SP" }],
      canChangeStatus: true, canVerify: false, catalogsError: "", catalogsLoading: false,
      catalogsRetry: 0,
      editing: false,
      emailInput: null, error: "", errorMessage: null, fieldErrors: {},
      fullNameInput: null, handleSubmit() {}, handleVerification: async () => true,
      phoneInput: null, professionChangeWarning: "",
      professions: [{ id: 2, name: "Psicologia", registration_required: false }],
      professionInput: null, qualificationsInput: null, registrationInput: null,
      registrationMaxLength: 40,
      registrationRequired: false, removeQualification() {}, saving: false,
      setCatalogsRetry() {}, setField() {}, setQualificationField() {},
      setUsersRetry() {}, setVerificationErrors() {},
      specialtyOptions: [{ id: 7, name: "Psicologia Clínica" }],
      userInput: null,
      users: [{ id: 4, username: "ana", full_name: "Ana Souza" }],
      usersError: "", usersLoading: false,
      verificationErrors: {}, verifyingIndex: null,
      values: {
        profession_id: "2", registration_number: "", full_name: "Ana Souza", phone: "",
        email: "", user_id: "", is_active: true,
        qualifications: [{
          key: "new-0", id: null, specialty: null, registration_body: null,
          specialty_id: "", registration_body_id: "", registration_number: "",
          uf: "", issue_date: "", valid_until: "", is_primary: false,
          verification_status: "not_informed", verified_at: null, evidence_note: "",
        }],
      },
    };
    const createMarkup = renderToStaticMarkup(createElement(ProfessionalForm, {
      form: baseForm, onCancel() {},
    }));
    assert.match(createMarkup, /Profissão/);
    assert.match(createMarkup, /Nome completo/);
    assert.match(createMarkup, /Vínculo com usuário/);
    assert.match(createMarkup, /Ana Souza \(ana\)/);
    assert.match(createMarkup, /Qualificações e registros/);
    assert.match(createMarkup, /Número do registro/);
    assert.match(createMarkup, /Adicionar especialidade/);
    assert.doesNotMatch(createMarkup, /Conferir registro/);
    assert.doesNotMatch(createMarkup, /name="is_active"/);
    assert.match(createMarkup, /Cadastrar profissional/);

    const editMarkup = renderToStaticMarkup(createElement(ProfessionalForm, {
      form: { ...baseForm, editing: true }, onCancel() {},
    }));
    assert.match(editMarkup, /name="is_active"/);
    assert.match(editMarkup, /Salvar alterações/);

    const shell = renderToStaticMarkup(createElement(Professionals, {
      creating: true, editing: false, children: createElement("div", { className: "child" }),
    }));
    assert.match(shell, /<h2 id="professionals-title">Novo profissional<\/h2>/);
    assert.match(shell, /class="child"/);
  } finally {
    await vite.close();
  }
});

test("a qualificação mostra pendência sem afirmar validade do registro", async () => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    cacheDir: "/tmp/clinica-vite-tests",
  });
  try {
    const { default: QualificationRow, QualificationVerification } = await vite.ssrLoadModule(
      "/src/features/professionals/components/QualificationRow.jsx",
    );
    const form = {
      canVerify: true, fieldErrors: {}, registrationMaxLength: 40, saving: false,
      setQualificationField() {}, setVerificationErrors() {}, removeQualification() {},
      handleVerification: async () => true, verificationErrors: {}, verifyingIndex: null,
    };
    const row = {
      key: "saved-3", id: 3, specialty: { name: "Cardiologia" },
      registration_body: { code: "CRM" }, specialty_id: "7", registration_body_id: "4",
      registration_number: "12345", uf: "SP", issue_date: "", valid_until: "",
      is_primary: true, verification_status: "format_ok", verified_at: null, evidence_note: "",
    };
    const html = renderToStaticMarkup(createElement(QualificationRow, {
      row, index: 0, form, specialties: [{ id: 7, name: "Cardiologia" }],
      bodies: [{ id: 4, code: "CRM", uf: "SP" }], registrationRequired: true,
    }));
    assert.match(html, /Cardiologia — CRM 12345/);
    assert.match(html, /Formato verificado — sem conferência externa/);
    assert.match(html, /Conferir registro/);
    assert.doesNotMatch(html, /registro válido/i);
    assert.doesNotMatch(html, /<form/);
    assert.match(html, /name="qualifications\.0\.registration_number"/);

    const verification = renderToStaticMarkup(createElement(QualificationVerification, {
      rowKey: "saved-3",
      verificationStatus: "manually_verified",
      evidenceNote: "",
      errors: {
        verification_status: "Status inválido.",
        evidence_note: "Descreva a evidência da conferência manual.",
      },
      verifying: false,
      onChangeStatus() {}, onChangeEvidence() {}, onSubmit() {}, onCancel() {},
    }));
    assert.doesNotMatch(verification, /<form/);
    assert.match(verification, /role="group"/);
    assert.match(verification, /Status inválido\./);
    assert.match(verification, /Descreva a evidência da conferência manual\./);
  } finally {
    await vite.close();
  }
});
