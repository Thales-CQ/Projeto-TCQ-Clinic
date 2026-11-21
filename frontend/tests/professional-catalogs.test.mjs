import assert from "node:assert/strict";
import test from "node:test";

import { groupedPermissions } from "../src/features/profiles/state/permissionCatalog.js";
import {
  CATALOG_SOURCE_OPTIONS,
  labelForCatalogType,
} from "../src/features/professionalSettings/catalogOptions.js";

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test("permission catalog exposes the professional profile permission groups", () => {
  const catalog = [
    { id: 22, code: "professions.view" },
    { id: 23, code: "professions.update" },
    { id: 24, code: "specialties.view" },
    { id: 25, code: "specialties.create" },
    { id: 26, code: "specialties.update" },
    { id: 27, code: "specialties.change_status" },
    { id: 28, code: "registrations.verify" },
    { id: 29, code: "reference_catalogs.view" },
    { id: 30, code: "reference_catalogs.configure" },
    { id: 31, code: "reference_catalogs.refresh" },
    { id: 32, code: "system_settings.view" },
    { id: 33, code: "system_settings.update" },
  ];
  const groups = groupedPermissions(catalog);
  assert.deepEqual(groups.map((group) => group.id), [
    "professional-catalogs", "reference-catalogs", "system-settings",
  ]);
  assert.deepEqual(groups[0].permissions.map(({ code }) => code), [
    "professions.view", "professions.update", "specialties.view",
    "specialties.create", "specialties.update", "specialties.change_status",
    "registrations.verify",
  ]);
  assert.equal(groups[0].permissions.at(-1).label, "Conferir registro profissional");
  assert.deepEqual(groups[1].permissions.map(({ code }) => code), [
    "reference_catalogs.view", "reference_catalogs.configure", "reference_catalogs.refresh",
  ]);
  assert.deepEqual(groups[2].permissions.map(({ code }) => code), [
    "system_settings.view", "system_settings.update",
  ]);
});

test("catalog source options include the configured HTTPS API and specialty label", () => {
  assert.deepEqual(CATALOG_SOURCE_OPTIONS, [
    { value: "local", label: "Snapshot local" },
    { value: "remote", label: "API configurada (HTTPS)" },
    { value: "inline", label: "JSON informado abaixo" },
  ]);
  assert.equal(labelForCatalogType("specialties"), "Especialidades");
  assert.equal(labelForCatalogType("diagnoses"), "Diagnósticos (CID-10)");
  assert.equal(labelForCatalogType("procedures"), "Procedimentos (SIGTAP)");
});

test("professional catalog API uses the expected routes, filters and CSRF writes", async () => {
  const api = await import("../src/services/api.js?professional-catalogs-contract");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (path, options = {}) => {
    calls.push({ path, options });
    if (path.endsWith("/auth/me")) {
      return response(200, { csrf_token: "catalog-csrf", user: { id: 1 } });
    }
    if (path.includes("/refresh")) {
      return response(200, { dry_run: true, report: { added_count: 1 } });
    }
    return response(200, { ok: true });
  };

  try {
    await api.getProfessions();
    await api.updateProfession(1, { registration_required: false });
    await api.getRegistrationBodies(2);
    await api.getSpecialties({ professionId: 2, active: true });
    await api.getAssignableSpecialties(2);
    await api.createSpecialty({ profession_id: 2, code: "CLINICA", name: "Clínica" });
    await api.updateSpecialty(3, { name: "Clínica geral" });
    await api.updateSpecialtyStatus(3, false);
    await api.verifyQualification(4, { verification_status: "manually_verified", evidence_note: "Site do CRP" });
    await api.getReferenceCatalogs();
    await api.configureReferenceCatalog(5, { active: false });
    await api.refreshReferenceCatalog(5, { source: "local", dry_run: true });
    await api.refreshReferenceCatalog(5, { source: "remote", dry_run: true });
    await api.getReferenceCatalogItems(5, { page: 2, perPage: 50 });
    await api.getSystemSettings();
    await api.updateSystemSettings({ require_registration_master: true });
  } finally {
    globalThis.fetch = originalFetch;
  }

  const reads = calls.filter(({ path, options }) =>
    !path.endsWith("/auth/me") && (!options.method || options.method === "GET"));
  assert.deepEqual(reads.map(({ path }) => path), [
    "/api/v1/professions",
    "/api/v1/registration-bodies?profession_id=2",
    "/api/v1/specialties?profession_id=2&active=true",
    "/api/v1/specialties/assignable?profession_id=2",
    "/api/v1/reference-catalogs",
    "/api/v1/reference-catalogs/5/items?page=2&per_page=50",
    "/api/v1/system-settings",
  ]);
  assert.ok(reads.every(({ options }) => options.cache === "no-store"));

  const writes = calls.filter(({ options }) => options.method);
  assert.deepEqual(writes.map(({ path, options }) => [
    path, options.method, JSON.parse(options.body), options.headers["X-CSRF-Token"],
  ]), [
    ["/api/v1/professions/1", "PATCH", { registration_required: false }, "catalog-csrf"],
    ["/api/v1/specialties", "POST", { profession_id: 2, code: "CLINICA", name: "Clínica" }, "catalog-csrf"],
    ["/api/v1/specialties/3", "PATCH", { name: "Clínica geral" }, "catalog-csrf"],
    ["/api/v1/specialties/3/status", "PATCH", { active: false }, "catalog-csrf"],
    ["/api/v1/qualifications/4/verify", "POST", {
      verification_status: "manually_verified", evidence_note: "Site do CRP",
    }, "catalog-csrf"],
    ["/api/v1/reference-catalogs/5/configuration", "PUT", { active: false }, "catalog-csrf"],
    ["/api/v1/reference-catalogs/5/refresh", "POST", { source: "local", dry_run: true }, "catalog-csrf"],
    ["/api/v1/reference-catalogs/5/refresh", "POST", { source: "remote", dry_run: true }, "catalog-csrf"],
    ["/api/v1/system-settings", "PUT", { require_registration_master: true }, "catalog-csrf"],
  ]);
});
