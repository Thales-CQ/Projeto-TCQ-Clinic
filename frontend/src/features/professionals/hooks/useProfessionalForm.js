import { useEffect, useMemo, useRef, useState } from "react";
import { clearUnsaved, markUnsaved } from "../../../components/ConfirmDialog/unsavedGuard.js";
import { showError } from "../../../components/Toast/toastState.js";
import {
  createProfessional,
  getAssignableUsers,
  updateProfessional,
} from "../../../services/api";
import {
  fieldForProfessionalFailure,
  REGISTRATION_MAX_LENGTH,
  userOptionLabel,
  validateProfessionalForm,
} from "../state/professionalForm";

function initialValues(professional) {
  return {
    registration_number: professional?.registration_number ?? "",
    full_name: professional?.full_name ?? "",
    phone: professional?.phone ?? "",
    email: professional?.email ?? "",
    user_id: professional?.user_id ? String(professional.user_id) : "",
    is_active: professional?.is_active ?? true,
  };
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
  professional, onSaved, onFailure, canChangeStatus = true,
}) {
  const editing = Boolean(professional);
  const linkedUser = professional?.user ?? null;
  const [values, setValues] = useState(() => initialValues(professional));
  const [users, setUsers] = useState(() => mergeUsers([], linkedUser));
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [usersRetry, setUsersRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const busy = useRef(false);
  const active = useRef(false);
  const onFailureRef = useRef(onFailure);
  const errorMessage = useRef(null);
  const registrationInput = useRef(null);
  const fullNameInput = useRef(null);
  const phoneInput = useRef(null);
  const emailInput = useRef(null);
  const userInput = useRef(null);
  const inputs = useMemo(() => ({
    registration_number: registrationInput,
    full_name: fullNameInput,
    phone: phoneInput,
    email: emailInput,
    user_id: userInput,
  }), []);

  useEffect(() => { onFailureRef.current = onFailure; }, [onFailure]);

  useEffect(() => {
    active.current = true;
    registrationInput.current?.focus();
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (error) errorMessage.current?.focus();
  }, [error]);

  useEffect(() => {
    let requestActive = true;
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

  function setField(name, value) {
    setValues((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
    markUnsaved();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy.current || (!editing && (usersLoading || Boolean(usersError)))) return;

    const { errors, payload } = validateProfessionalForm(values, {
      includeStatus: editing && canChangeStatus,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const [field] = Object.keys(errors);
      inputs[field]?.current?.focus();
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
        inputs[field]?.current?.focus();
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
    canChangeStatus,
    editing,
    emailInput,
    error,
    errorMessage,
    fieldErrors,
    fullNameInput,
    handleSubmit,
    linkedUser,
    phoneInput,
    registrationInput,
    registrationMaxLength: REGISTRATION_MAX_LENGTH,
    saving,
    setField,
    setUsersRetry,
    userInput,
    users,
    usersError,
    usersLoading,
    usersRetry,
    values,
  };
}
