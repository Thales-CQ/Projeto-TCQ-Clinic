export function labelForCatalogType(type) {
  if (type === "diagnoses") return "Diagnósticos (CID-10)";
  if (type === "procedures") return "Procedimentos (SIGTAP)";
  if (type === "specialties") return "Especialidades";
  return type;
}

export const CATALOG_SOURCE_OPTIONS = [
  { value: "local", label: "Snapshot local" },
  { value: "remote", label: "API configurada (HTTPS)" },
  { value: "inline", label: "JSON informado abaixo" },
];
