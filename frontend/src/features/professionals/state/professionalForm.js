export const REGISTRATION_MAX_LENGTH = 40;

export function normalizeRegistrationNumber(value) {
  return String(value ?? "").replace(/\s+/gu, " ").trim().toLocaleUpperCase("pt-BR");
}

export function validateRegistrationNumber(value, { required = true } = {}) {
  const normalized = normalizeRegistrationNumber(value);
  if (!normalized) {
    if (required) throw new Error("Informe o registro profissional.");
    return null;
  }
  if ([...normalized].length > REGISTRATION_MAX_LENGTH) {
    throw new Error(`O registro profissional deve ter no máximo ${REGISTRATION_MAX_LENGTH} caracteres.`);
  }
  if (!/^[A-Z0-9./() -]+$/u.test(normalized)) {
    throw new Error("Registro profissional contém caracteres inválidos.");
  }
  return normalized;
}

export function validatePositiveId(value, label) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error(`Selecione ${label}.`);
  if (!/^\d+$/u.test(raw)) throw new Error(`Selecione ${label} válido.`);
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error(`Selecione ${label} válido.`);
  return id;
}

export function validateOptionalId(value, label) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return validatePositiveId(raw, label);
}

export function validateOptionalDate(value, label) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(raw);
  if (!parts) throw new Error(`${label} deve estar no formato AAAA-MM-DD.`);
  const [, year, month, day] = parts.map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  const valid = parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
  if (!valid) throw new Error(`${label} deve ser uma data válida.`);
  return raw;
}

export function validateOptionalUf(value) {
  const normalized = String(value ?? "").trim().toLocaleUpperCase("pt-BR");
  if (!normalized) return null;
  if (!/^[A-Z]{2}$/u.test(normalized)) throw new Error("Informe uma UF com 2 letras.");
  return normalized;
}

export function validateQualification(row) {
  const errors = {};
  const normalized = {};
  const validators = [
    ["specialty_id", (value) => validatePositiveId(value, "uma especialidade")],
    ["registration_body_id", (value) => validateOptionalId(value, "um conselho")],
    ["registration_number", (value) => validateRegistrationNumber(value, { required: false })],
    ["uf", validateOptionalUf],
    ["issue_date", (value) => validateOptionalDate(value, "Data de emissão")],
    ["valid_until", (value) => validateOptionalDate(value, "Validade")],
  ];
  for (const [field, validator] of validators) {
    try {
      normalized[field] = validator(row?.[field]);
    } catch (failure) {
      errors[field] = failure.message;
    }
  }
  if (normalized.issue_date && normalized.valid_until
    && normalized.valid_until < normalized.issue_date) {
    errors.valid_until = "A validade não pode ser anterior à data de emissão.";
  }
  normalized.is_primary = row?.is_primary === true;
  return { errors, normalized };
}

export function qualificationLabel(qualification) {
  const specialty = String(qualification?.specialty?.name ?? "").trim();
  const number = String(qualification?.registration_number ?? "").trim();
  const body = String(qualification?.registration_body?.code ?? "").trim();
  return [specialty, number && `${body ? `${body} ` : ""}${number}`].filter(Boolean).join(" — ")
    || "Qualificação";
}

export function validateProfessionalFullName(value) {
  const normalized = String(value ?? "").replace(/\s+/gu, " ").trim();
  const words = normalized.split(" ").filter(Boolean);
  if (words.length < 2 || words.some((word) => !/\p{L}/u.test(word))) {
    throw new Error("Informe o nome completo com pelo menos nome e sobrenome.");
  }
  return normalized;
}

export function validateProfessionalPhone(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (!/^[-0-9\s()]+$/u.test(raw)) {
    throw new Error("Telefone contém caracteres inválidos.");
  }
  const digits = raw.replace(/\D/gu, "");
  if (digits.length !== 10 && digits.length !== 11) {
    throw new Error("Informe um telefone com 10 ou 11 dígitos.");
  }
  return digits;
}

export function validateProfessionalEmail(value) {
  const normalized = String(value ?? "").trim().toLocaleLowerCase("pt-BR");
  if (!normalized) return null;
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(normalized)) {
    throw new Error("Informe um e-mail válido.");
  }
  return normalized;
}

export function validateUserLink(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (!/^\d+$/u.test(raw)) throw new Error("Selecione um usuário válido.");
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) throw new Error("Selecione um usuário válido.");
  return id;
}

export function userOptionLabel(user) {
  if (!user) return "";
  const name = String(user.full_name ?? "").trim();
  const username = String(user.username ?? "").trim();
  if (name && username && name.toLocaleLowerCase("pt-BR") !== username.toLocaleLowerCase("pt-BR")) {
    return `${name} (${username})`;
  }
  return name || username || `Usuário ${user.id}`;
}

export function validateProfessionalForm(
  values, { includeStatus = false, registrationRequired = false } = {},
) {
  const payload = {};
  const errors = {};
  const validators = [
    ["profession_id", (value) => validatePositiveId(value, "uma profissão")],
    ["registration_number", (value) => validateRegistrationNumber(value, { required: false })],
    ["full_name", validateProfessionalFullName],
    ["phone", validateProfessionalPhone],
    ["email", validateProfessionalEmail],
    ["user_id", validateUserLink],
  ];

  for (const [field, validator] of validators) {
    try {
      payload[field] = validator(values?.[field]);
    } catch (failure) {
      errors[field] = failure.message;
    }
  }

  const rows = Array.isArray(values?.qualifications) ? values.qualifications : [];
  const qualifications = [];
  const seenSpecialties = new Set();
  rows.forEach((row, index) => {
    const { errors: rowErrors, normalized } = validateQualification(row);
    let specialtyId = null;
    try {
      specialtyId = validatePositiveId(row?.specialty_id, "uma especialidade");
    } catch {
      // O erro de specialty_id já foi registrado pelo validador da linha.
    }
    if (specialtyId !== null) {
      if (seenSpecialties.has(specialtyId)) {
        rowErrors.specialty_id = "Especialidade duplicada no mesmo profissional.";
      }
      seenSpecialties.add(specialtyId);
    }
    if (row?.registration_body_id && !normalized.registration_number) {
      rowErrors.registration_number = "Informe o número de registro do conselho selecionado.";
    }
    for (const [field, message] of Object.entries(rowErrors)) {
      errors[`qualifications.${index}.${field}`] = message;
    }
    qualifications.push(normalized);
  });
  payload.qualifications = qualifications;

  if (registrationRequired && !payload.registration_number
    && !qualifications.some((item) => item.registration_number)) {
    errors.qualifications = "Informe o número de registro em pelo menos uma qualificação.";
  }

  if (includeStatus) payload.is_active = values?.is_active === true;
  return { errors, payload };
}

export function fieldForProfessionalFailure(failure) {
  if (failure?.errors && typeof failure.errors === "object") {
    const [field] = Object.keys(failure.errors);
    if (field) return field;
  }
  const message = String(failure?.message ?? "").toLocaleLowerCase("pt-BR");
  if (message.includes("qualification") || message.includes("qualificação")
    || message.includes("registro")) return "qualifications";
  if (message.includes("profissão")) return "profession_id";
  if (message.includes("usuário")) return "user_id";
  if (message.includes("nome completo")) return "full_name";
  if (message.includes("e-mail")) return "email";
  if (message.includes("telefone")) return "phone";
  return null;
}
