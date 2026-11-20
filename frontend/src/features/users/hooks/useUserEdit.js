import { useEffect, useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { clearUnsaved, markUnsaved } from "../../../components/ConfirmDialog/unsavedGuard.js";
import { showError } from "../../../components/Toast/toastState.js";
import { getAssignableProfiles, getUser, updateUserStatus } from "../../../services/api";
import { statusChanged } from "../state/userEditState";

export async function completeUserEditStatus(updatedUser, {
  originalIsActive,
  desiredStatus,
  statusIncluded = false,
}) {
  if (statusChanged(originalIsActive, desiredStatus) && !statusIncluded) {
    const status = await updateUserStatus(updatedUser.id, desiredStatus);
    return status.user;
  }
  return updatedUser;
}

export default function useUserEdit({ userId, onSaved, onFailure, canAssignProfiles = false, passwordButton }) {
  const [user, setUser] = useState(null);
  const [originalIsActive, setOriginalIsActive] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [working, setWorking] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    const request = canAssignProfiles
      ? Promise.all([getUser(userId), getAssignableProfiles()])
      : getUser(userId).then((userData) => [userData, { profiles: [] }]);
    request.then(
      ([userData, profilesData]) => {
        if (!active) return;
        setUser(userData.user);
        setOriginalIsActive(userData.user.is_active);
        setProfiles(profilesData.profiles.length ? profilesData.profiles : (userData.user.profiles ?? []));
      },
      (failure) => {
        if (!active) return;
        setLoadError(failure.message);
        onFailure(failure);
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, onFailure, canAssignProfiles]);

  async function changeStatus() {
    if (!user) return;
    const displayName = user.full_name || user.username;
    const activating = !user.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} usuário?`,
      description: activating
        ? `${displayName} voltará a poder entrar no sistema. A alteração será aplicada quando você salvar o formulário.`
        : `${displayName} não poderá entrar no sistema e as sessões ativas deixarão de ser aceitas no próximo acesso.${user.is_admin ? " Se este for o último administrador ativo, a alteração será recusada." : ""} A alteração será aplicada quando você salvar o formulário.`,
      confirmLabel: `${verb} usuário`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;
    setStatusError("");
    setStatusMessage(activating
      ? "Reativação preparada. Salve o formulário para aplicar."
      : "Inativação preparada. Salve o formulário para aplicar.");
    markUnsaved();
    setUser((current) => ({ ...current, is_active: !current.is_active }));
  }

  async function handleFormSaved(updatedUser, { statusIncluded = false } = {}) {
    const desiredStatus = user.is_active;
    try {
      const savedUser = await completeUserEditStatus(updatedUser, {
        originalIsActive,
        desiredStatus,
        statusIncluded,
      });
      setUser(savedUser);
      setOriginalIsActive(savedUser.is_active);
      setStatusMessage("");
      clearUnsaved();
      onSaved(savedUser);
    } catch (failure) {
      setStatusError(failure.message);
      showError(failure.message);
      throw failure;
    }
  }

  function cancelPasswordReset() {
    setResettingPassword(false);
    // The trigger becomes enabled after React commits the close.
    requestAnimationFrame(() => passwordButton.current?.focus());
  }

  return {
    cancelPasswordReset, changeStatus, handleFormSaved, loadError, loading,
    profiles, resettingPassword, setResettingPassword, setWorking, statusError, statusMessage,
    user, working,
  };
}
