import { useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { updateProfessionalStatus } from "../../../services/api";

export default function useProfessionalListStatus({
  onStatusUpdated = () => {},
  canChangeStatus = false,
  onFailure,
}) {
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  async function changeStatus(professional) {
    if (updatingStatusId !== null) return;
    const activating = !professional.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} profissional?`,
      description: activating
        ? `${professional.full_name} voltará a ficar disponível para novos fluxos clínicos.`
        : `${professional.full_name} ficará indisponível para novos fluxos clínicos. O registro profissional será mantido.`,
      confirmLabel: `${verb} profissional`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;

    setUpdatingStatusId(professional.id);
    setStatusError("");
    setStatusMessage("");
    try {
      const data = await updateProfessionalStatus(professional.id, activating);
      onStatusUpdated(data.professional);
      setStatusMessage(activating
        ? `${professional.full_name} reativado com sucesso.`
        : `${professional.full_name} inativado com sucesso.`);
    } catch (failure) {
      setStatusError(failure.message);
      onFailure?.(failure);
    } finally {
      setUpdatingStatusId(null);
    }
  }

  return {
    canChangeStatus,
    changeStatus,
    statusError,
    statusMessage,
    updatingStatusId,
  };
}
