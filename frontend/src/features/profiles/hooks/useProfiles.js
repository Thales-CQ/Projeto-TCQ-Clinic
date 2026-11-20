import { useEffect, useState } from "react";
import { dismissToast, showSuccess } from "../../../components/Toast/toastState.js";
import { useAuth } from "../../../hooks/useAuth";
import { resolveDestination } from "../../../routes/navigation";

export default function useProfiles({ view = "consultar", onViewChange }) {
  const { hasPermission } = useAuth();
  const [editingId, setEditingId] = useState(null);
  const [reload, setReload] = useState(0);
  const creating = view === "cadastrar";
  const editing = !creating && editingId !== null;
  const canView = hasPermission("profiles.view");

  useEffect(() => {
    function handleRouteChange() {
      const destination = resolveDestination(window.location.hash);
      if (destination.id !== "perfis" || destination.view !== "cadastrar") return;
      setEditingId(null);
      dismissToast();
    }
    window.addEventListener("hashchange", handleRouteChange);
    return () => window.removeEventListener("hashchange", handleRouteChange);
  }, []);

  function handleSaved(wasEditing = false) {
    setEditingId(null);
    setReload((current) => current + 1);
    showSuccess(wasEditing ? "Perfil atualizado com sucesso." : "Perfil cadastrado com sucesso.");
    if (wasEditing || canView) onViewChange("consultar");
  }

  return {
    canEdit: hasPermission("profiles.update"),
    canView,
    creating,
    editing,
    editingId,
    handleSaved,
    onEdit: (id) => { dismissToast(); setEditingId(id); },
    onRetry: () => setReload((current) => current + 1),
    reload,
    resetEditing: () => { setEditingId(null); dismissToast(); },
  };
}
