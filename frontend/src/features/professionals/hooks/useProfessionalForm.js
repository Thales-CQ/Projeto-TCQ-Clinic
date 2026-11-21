import { useEffect, useMemo, useRef, useState } from "react";
import { clearUnsaved, markUnsaved } from "../../../components/ConfirmDialog/unsavedGuard.js";
import { showError, showSuccess } from "../../../components/Toast/toastState.js";
import {
  createProfessional,
  getAssignableSpecialties,
  getAssignableUsers,
  getProfessions,
  getRegistrationBodies,
  updateProfessional,
  verifyQualification,
} from "../../../services/api";
import {
  fieldForProfessionalFailure,
  qualificationLabel,
  REGISTRATION_MAX_LENGTH,
  userOptionLabel,
  validateProfessionalForm,
} from "../state/professionalForm";

function qualificationRow(qualification, index) {
  return {
    key: qualification?.id ? `saved-${qualification.id}` : `new-${index}`,
    id: qualification?.id ?? null,
    specialty: qualification?.specialty ?? null,
    registration_body: qualification?.registration_body ?? null,
    specialty_id: qualification?.specialty_id ? String(qualification.specialty_id) : "",
    registration_body_id: qualification?.registration_body_id
      ? String(qualification.registration_body_id) : "",
    registration_number: qualification?.registration_number ?? "",
    uf: qualification?.uf ?? "",
    issue_date: qualification?.issue_date ?? "",
    valid_until: qualification?.valid_until ?? "",
    is_primary: qualification?.is_primary === true,
    verification_status: qualification?.verification_status ?? "not_informed",
    verified_at: qualification?.verified_at ?? null,
    evidence_note: qualification?.evidence_note ?? "",
  };
}

function initialValues(professional) {
  return {
    profession_id: professional?.profession_id ? String(professional.profession_id) : "",
    registration_number: professional?.registration_number ?? "",
    full_name: professional?.full_name ?? "",
    phone: professional?.phone ?? "",
    email: professional?.email ?? "",
    user_id: professional?.user_id ? String(professional.user_id) : "",
    is_active: professional?.is_active ?? true,
    qualifications: (professional?.qualifications ?? []).map(qualificationRow),
  };
}

export function reindexFieldErrors(errors, removedIndex) {
  return Object.fromEntries(Object.entries(errors).flatMap(([field, message]) => {
    const match = /^qualifications\.(\d+)\.(.+)$/u.exec(field);
    if (!match) return [[field, message]];
    const index = Number(match[1]);
    if (index === removedIndex) return [];
    const nextIndex = index > removedIndex ? index - 1 : index;
    return [[`qualifications.${nextIndex}.${match[2]}`, message]];
  }));
}

export function reindexVerificationErrors(errors, removedIndex) {
  return Object.fromEntries(Object.entries(errors).flatMap(([key, value]) => {
    const index = Number(key);
    if (!Number.isInteger(index) || index === removedIndex) return [];
    const nextIndex = index > removedIndex ? index - 1 : index;
    return [[String(nextIndex), value]];
  }));
}

function mergeUsers(assignable, linkedUser) {
  const users = Array.isArray(assignable) ? [...assignable] : [];
  if (linkedUser && !users.some((user) => user.id === linkedUser.id)) {
    users.unshift(linkedUser);
  }
  return users.sort((a, b) => userOptionLabel(a).localeCompare(
    userOptionLabel(b), "pt-BR", { sensitivity: "base" },
  ));
}

export default function useProfessionalForm({
  professional, onSaved, onFailure, canChangeStatus = true, canVerify = false,
}) {
  const editing = Boolean(professional);
  const linkedUser = professional?.user ?? null;
  const originalValues = useRef(initialValues(professional));
  const [values, setValues] = useState(() => initialValues(professional));
  const [users, setUsers] = useState(() => mergeUsers([], linkedUser));
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [usersRetry, setUsersRetry] = useState(0);
  const [professions, setProfessions] = useState([]);
  const [bodies, setBodies] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [catalogsLoading, setCatalogsLoading] = useState(true);
  const [catalogsError, setCatalogsError] = useState("");
  const [catalogsRetry, setCatalogsRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [verifyingIndex, setVerifyingIndex] = useState(null);
  const [verificationErrors, setVerificationErrors] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [professionChangeWarning, setProfessionChangeWarning] = useState("");
  const busy = useRef(false);
  const active = useRef(false);
  const rowCounter = useRef((professional?.qualifications ?? []).length);
  const onFailureRef = useRef(onFailure);
  const errorMessage = useRef(null);
  const professionInput = useRef(null);
  const qualificationsInput = useRef(null);
  const registrationInput = useRef(null);
  const fullNameInput = useRef(null);
  const phoneInput = useRef(null);
  const emailInput = useRef(null);
  const userInput = useRef(null);
  const inputs = useMemo(() => ({
    profession_id: professionInput,
    qualifications: qualificationsInput,
    registration_number: registrationInput,
    full_name: fullNameInput,
    phone: phoneInput,
    email: emailInput,
    user_id: userInput,
  }), []);

  useEffect(() => { onFailureRef.current = onFailure; }, [onFailure]);

  useEffect(() => {
    active.current = true;
    professionInput.current?.focus();
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (error) errorMessage.current?.focus();
  }, [error]);

  useEffect(() => {
    let requestActive = true;
    setUsersError("");
    setUsersLoading(true);
    getAssignableUsers().then(
      (data) => {
        if (requestActive) setUsers(mergeUsers(data.users, linkedUser));
      },
      (failure) => {
        if (!requestActive) return;
        setUsersError(failure.message);
        onFailureRef.current?.(failure);
      },
    ).finally(() => { if (requestActive) setUsersLoading(false); });
    return () => { requestActive = false; };
  }, [linkedUser, usersRetry]);

  useEffect(() => {
    let requestActive = true;
    setCatalogsError("");
    setCatalogsLoading(true);
    getProfessions().then(
      (data) => {
        if (!requestActive) return;
        const activeProfessions = (data.professions ?? []).filter((item) => item.active !== false);
        setProfessions(activeProfessions);
        setValues((current) => current.profession_id ? current : {
          ...current,
          profession_id: activeProfessions[0] ? String(activeProfessions[0].id) : "",
        });
      },
      (failure) => {
        if (!requestActive) return;
        setCatalogsError(failure.message);
        onFailureRef.current?.(failure);
      },
    ).finally(() => { if (requestActive) setCatalogsLoading(false); });
    return () => { requestActive = false; };
  }, [catalogsRetry]);

  useEffect(() => {
    const professionId = values.profession_id;
    if (!professionId) {
      setBodies([]);
      setSpecialties([]);
      return undefined;
    }
    let requestActive = true;
    setCatalogsError("");
    Promise.all([
      getRegistrationBodies(professionId),
      getAssignableSpecialties(professionId),
    ]).then(
      ([bodyData, specialtyData]) => {
        if (!requestActive) return;
        setBodies(bodyData.registration_bodies ?? []);
        setSpecialties(specialtyData.specialties ?? []);
      },
      (failure) => {
        if (!requestActive) return;
        setCatalogsError(failure.message);
        onFailureRef.current?.(failure);
      },
    );
    return () => { requestActive = false; };
  }, [values.profession_id, catalogsRetry]);

  const selectedProfession = professions.find(
    (item) => String(item.id) === values.profession_id,
  ) ?? null;
  const registrationRequired = selectedProfession?.registration_required === true;

  const specialtyOptions = useMemo(() => {
    const options = [...specialties];
    for (const row of values.qualifications) {
      if (!row.id || !row.specialty_id) continue;
      if (options.some((item) => String(item.id) === row.specialty_id)) continue;
      if (row.specialty) options.push({ ...row.specialty, inactive: true });
    }
    return options.sort((a, b) => String(a.name ?? "").localeCompare(
      String(b.name ?? ""), "pt-BR", { sensitivity: "base" },
    ));
  }, [specialties, values.qualifications]);

  function clearFieldError(field) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function clearQualificationErrors() {
    setFieldErrors((current) => Object.fromEntries(
      Object.entries(current).filter(([field]) => !field.startsWith("qualifications")),
    ));
    setVerificationErrors({});
  }

  function setField(name, value) {
    if (name === "profession_id" && value !== originalValues.current.profession_id) {
      setValues((current) => ({
        ...current,
        profession_id: value,
        qualifications: [],
      }));
      clearQualificationErrors();
      setProfessionChangeWarning(
        "Ao trocar a profissão, as qualificações anteriores são removidas. Adicione novas especialidades abaixo.",
      );
    } else if (name === "profession_id") {
      setValues((current) => ({
        ...current,
        profession_id: value,
        qualifications: originalValues.current.qualifications.map((row, index) => ({
          ...row, key: `restored-${index}-${row.id ?? "new"}`,
        })),
      }));
      clearQualificationErrors();
      setProfessionChangeWarning("");
    } else {
      setValues((current) => ({ ...current, [name]: value }));
    }
    clearFieldError(name);
    markUnsaved();
  }

  function setQualificationField(index, field, value) {
    setValues((current) => ({
      ...current,
      qualifications: current.qualifications.map((row, rowIndex) => (
        rowIndex === index ? { ...row, [field]: value } : row
      )),
    }));
    clearFieldError(`qualifications.${index}.${field}`);
    markUnsaved();
  }

  function addQualification() {
    rowCounter.current += 1;
    setValues((current) => ({
      ...current,
      qualifications: [...current.qualifications, qualificationRow(null, rowCounter.current)],
    }));
    markUnsaved();
  }

  function removeQualification(index) {
    setValues((current) => ({
      ...current,
      qualifications: current.qualifications.filter((_, rowIndex) => rowIndex !== index),
    }));
    setFieldErrors((current) => reindexFieldErrors(current, index));
    setVerificationErrors((current) => reindexVerificationErrors(current, index));
    markUnsaved();
  }

  async function handleVerification(index, payload) {
    const row = values.qualifications[index];
    if (!row?.id || verifyingIndex !== null) return;
    setVerifyingIndex(index);
    setVerificationErrors((current) => ({ ...current, [index]: {} }));
    try {
      const result = await verifyQualification(row.id, payload);
      setValues((current) => ({
        ...current,
        qualifications: current.qualifications.map((item, rowIndex) => (
          rowIndex === index ? {
            ...item,
            verification_status: result.verification_status,
            evidence_note: result.evidence_note ?? payload.evidence_note ?? "",
            verified_at: result.verified_at ?? new Date().toISOString(),
          } : item
        )),
      }));
      showSuccess("Conferência registrada com sucesso.");
      return true;
    } catch (failure) {
      if (failure.errors) {
        setVerificationErrors((current) => ({ ...current, [index]: failure.errors }));
      } else {
        showError(failure.message);
      }
      onFailureRef.current?.(failure);
      return false;
    } finally {
      setVerifyingIndex(null);
    }
  }

  function focusField(field) {
    (inputs[field]?.current ?? document.querySelector(`[name="${field}"]`))?.focus();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy.current || (!editing && (usersLoading || Boolean(usersError) || catalogsLoading
      || Boolean(catalogsError) || !values.profession_id))) return;

    const { errors, payload } = validateProfessionalForm(values, {
      includeStatus: editing && canChangeStatus,
      registrationRequired,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusField(Object.keys(errors)[0]);
      return;
    }

    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const result = editing
        ? await updateProfessional(professional.id, payload)
        : await createProfessional(payload);
      clearUnsaved();
      if (active.current) onSaved(result.professional);
    } catch (failure) {
      const field = fieldForProfessionalFailure(failure);
      if (field) {
        setFieldErrors((current) => ({
          ...current,
          [field]: failure.errors?.[field] || failure.message,
        }));
        focusField(field);
      } else {
        setError(failure.message);
        showError(failure.message);
      }
      onFailureRef.current?.(failure);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return {
    bodies,
    canChangeStatus,
    canVerify,
    catalogsError,
    catalogsLoading,
    catalogsRetry,
    editing,
    emailInput,
    error,
    errorMessage,
    fieldErrors,
    fullNameInput,
    handleSubmit,
    handleVerification,
    linkedUser,
    phoneInput,
    professionChangeWarning,
    professions,
    professionInput,
    qualificationsInput,
    registrationInput,
    registrationMaxLength: REGISTRATION_MAX_LENGTH,
    registrationRequired,
    saving,
    setCatalogsRetry,
    setField,
    setQualificationField,
    setUsersRetry,
    setVerificationErrors,
    specialtyOptions,
    userInput,
    users,
    usersError,
    usersLoading,
    usersRetry,
    values,
    verificationErrors,
    verifyingIndex,
    addQualification,
    removeQualification,
    qualificationLabel,
  };
}
