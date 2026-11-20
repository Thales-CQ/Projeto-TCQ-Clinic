import { useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { updatePatientStatus } from "../../../services/api";

export default function usePatientListStatus({
  onStatusUpdated = () => {},
  canEdit = false,
  canChangeStatus = false,
}) {
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  async function changeStatus(patient) {
    if (updatingStatusId !== null) return;
    const activating = !patient.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} paciente?`,
      description: activating
        ? `${patient.full_name} voltará a ficar disponível para novos atendimentos.`
        : `${patient.full_name} ficará indisponível para novos atendimentos. O histórico e o número do prontuário serão mantidos.`,
      confirmLabel: `${verb} paciente`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;
    setUpdatingStatusId(patient.id);
    setStatusError("");
    setStatusMessage("");
    try {
      const data = await updatePatientStatus(patient.id, activating);
      onStatusUpdated(data.patient);
      setStatusMessage(activating
        ? `${patient.full_name} reativado com sucesso.`
        : `${patient.full_name} inativado com sucesso.`);
    } catch (failure) {
      setStatusError(failure.message);
    } finally {
      setUpdatingStatusId(null);
    }
  }

  const externalStatus = canChangeStatus && !canEdit;
  const hasActions = canEdit || externalStatus;

  return {
    changeStatus, externalStatus, hasActions, statusError, statusMessage, updatingStatusId,
  };
}
