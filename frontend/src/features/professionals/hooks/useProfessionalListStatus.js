import { useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { showError, showSuccess } from "../../../components/Toast/toastState.js";
import { updateProfessionalStatus } from "../../../services/api";

export default function useProfessionalListStatus({
  onStatusUpdated = () => {},
  canChangeStatus = false,
  onFailure,
}) {
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  async function changeStatus(professional) {
    if (updatingStatusId !== null) return;
    const activating = !professional.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} profissional?`,
      description: activating
        ? `${professional.full_name} voltará a constar como ativo no sistema.`
        : `${professional.full_name} ficará inativo no sistema. O registro profissional será mantido.`,
      confirmLabel: `${verb} profissional`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;

    setUpdatingStatusId(professional.id);
    try {
      const data = await updateProfessionalStatus(professional.id, activating);
      onStatusUpdated(data.professional);
      showSuccess(activating
        ? `${professional.full_name} reativado com sucesso.`
        : `${professional.full_name} inativado com sucesso.`);
    } catch (failure) {
      showError(failure.message);
      onFailure?.(failure);
    } finally {
      setUpdatingStatusId(null);
    }
  }

  return { canChangeStatus, changeStatus, updatingStatusId };
}
