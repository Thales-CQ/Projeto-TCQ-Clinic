import { useEffect, useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { clearUnsaved, markUnsaved } from "../../../components/ConfirmDialog/unsavedGuard.js";
import { showError } from "../../../components/Toast/toastState.js";
import { getPatient, updatePatientStatus } from "../../../services/api";

export default function usePatientEdit({ patientId, onUpdated }) {
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    getPatient(patientId).then(
      (data) => {
        if (!active) return;
        setPatient(data.patient);
      },
      (failure) => { if (active) setError(failure.message); },
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [patientId]);

  async function handleStatusChange() {
    if (!patient) return;
    const activating = !patient.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} paciente?`,
      description: activating
        ? `${patient.full_name} voltará a constar como ativo no sistema. A alteração será aplicada quando você salvar o formulário.`
        : `${patient.full_name} ficará inativo no sistema. O histórico e o número do prontuário serão mantidos. A alteração será aplicada quando você salvar o formulário.`,
      confirmLabel: `${verb} paciente`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;
    setStatusError("");
    setStatusMessage(activating
      ? "Reativação preparada. Salve o formulário para aplicar."
      : "Inativação preparada. Salve o formulário para aplicar.");
    markUnsaved();
    setPatient((current) => ({ ...current, is_active: !current.is_active }));
  }

  async function handlePatientUpdated(updatedPatient) {
    try {
      if (updatedPatient.is_active !== patient.is_active) {
        const status = await updatePatientStatus(patient.id, updatedPatient.is_active);
        setPatient(status.patient);
        onUpdated(status.patient);
      } else {
        setPatient(updatedPatient);
        onUpdated(updatedPatient);
      }
      setStatusMessage("");
      clearUnsaved();
    } catch (failure) {
      setStatusError(failure.message);
      showError(failure.message);
      throw failure;
    }
  }

  return {
    error,
    handlePatientUpdated,
    handleStatusChange,
    loading,
    patient,
    statusError,
    statusMessage,
  };
}
