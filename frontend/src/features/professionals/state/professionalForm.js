export const REGISTRATION_MAX_LENGTH = 40;

export function normalizeRegistrationNumber(value) {
  return String(value ?? "").replace(/\s+/gu, " ").trim().toLocaleUpperCase("pt-BR");
}

export function validateRegistrationNumber(value) {
  const normalized = normalizeRegistrationNumber(value);
  if (!normalized) throw new Error("Informe o registro profissional.");
  if ([...normalized].length > REGISTRATION_MAX_LENGTH) {
    throw new Error(`O registro profissional deve ter no máximo ${REGISTRATION_MAX_LENGTH} caracteres.`);
  }
  if (!/^[A-Z0-9./() -]+$/u.test(normalized)) {
    throw new Error("Registro profissional contém caracteres inválidos.");
  }
  return normalized;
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

export function validateProfessionalForm(values, { includeStatus = false } = {}) {
  const payload = {};
  const errors = {};
  const validators = [
    ["registration_number", validateRegistrationNumber],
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

  if (includeStatus) payload.is_active = values?.is_active === true;
  return { errors, payload };
}

export function fieldForProfessionalFailure(failure) {
  if (failure?.errors && typeof failure.errors === "object") {
    const [field] = Object.keys(failure.errors);
    if (field) return field;
  }
  const message = String(failure?.message ?? "");
  if (message.includes("Registro profissional")) return "registration_number";
  if (message.includes("Usuário")) return "user_id";
  if (message.includes("nome completo")) return "full_name";
  if (message.includes("e-mail")) return "email";
  if (message.includes("Telefone")) return "phone";
  return null;
}
