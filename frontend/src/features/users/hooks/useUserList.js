import { useEffect, useMemo, useRef, useState } from "react";
import { requestConfirmation } from "../../../components/ConfirmDialog/confirmationState.js";
import { getUsers, updateUserStatus } from "../../../services/api";
import { normalizeUserSearch, selectUsers } from "../state/userListQuery";

export async function updateStatusFromList(user, { onStatusUpdated, onFailure }) {
  try {
    const data = await updateUserStatus(user.id, !user.is_active);
    onStatusUpdated(data.user);
    return "";
  } catch (failure) {
    onFailure?.(failure);
    return failure.message;
  }
}

export default function useUserList({ onFailure, initialUsers = [], initialLoading = true }) {
  const [users, setUsers] = useState(initialUsers);
  const [loading, setLoading] = useState(initialLoading);
  const [error, setError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [updatingStatusId, setUpdatingStatusId] = useState(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const searchInput = useRef(null);
  const normalizedSearch = normalizeUserSearch(search);
  const updating = loading || normalizedSearch !== appliedSearch;
  const visibleUsers = useMemo(() => selectUsers(users, appliedSearch), [users, appliedSearch]);

  async function changeStatus(user) {
    if (updatingStatusId !== null) return;
    const displayName = user.full_name || user.username;
    const activating = !user.is_active;
    const verb = activating ? "Reativar" : "Inativar";
    const confirmed = await requestConfirmation({
      title: `${verb} usuário?`,
      description: activating
        ? `${displayName} voltará a poder entrar no sistema.`
        : `${displayName} não poderá entrar no sistema e as sessões ativas deixarão de ser aceitas no próximo acesso.${user.is_admin ? " Se este for o último administrador ativo, a alteração será recusada." : ""}`,
      confirmLabel: `${verb} usuário`,
      cancelLabel: "Cancelar",
    });
    if (!confirmed) return;
    setUpdatingStatusId(user.id);
    setStatusError("");
    setStatusMessage("");
    try {
      const statusError = await updateStatusFromList(user, {
        onStatusUpdated(updatedUser) {
          setUsers((current) => current.map((item) => item.id === user.id ? updatedUser : item));
        },
        onFailure,
      });
      setStatusError(statusError);
      if (!statusError) {
        setStatusMessage(activating
          ? `${displayName} reativado com sucesso.`
          : `${displayName} inativado com sucesso.`);
      }
    } finally {
      setUpdatingStatusId(null);
    }
  }

  useEffect(() => {
    const timeoutId = setTimeout(() => setAppliedSearch(normalizedSearch), 300);
    return () => clearTimeout(timeoutId);
  }, [normalizedSearch]);

  useEffect(() => {
    searchInput.current?.focus();
    let active = true;
    getUsers().then(
      (data) => { if (active) setUsers(data.users); },
      (failure) => {
        if (!active) return;
        setError(failure.message);
        onFailure(failure);
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [onFailure]);

  return {
    appliedSearch, changeStatus, error, loading, onSearchChange: (event) => setSearch(event.target.value),
    search, searchInput, updating, updatingStatusId, visibleUsers,
    statusError,
    statusMessage,
  };
}
