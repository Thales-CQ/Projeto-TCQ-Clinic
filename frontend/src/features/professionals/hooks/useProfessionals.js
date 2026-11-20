import { useCallback, useEffect, useState } from "react";
import { dismissToast, showSuccess } from "../../../components/Toast/toastState.js";
import { useAuth } from "../../../hooks/useAuth";
import { resolveDestination } from "../../../routes/navigation";
import { getProfessionals } from "../../../services/api";

const PER_PAGE = 20;

export default function useProfessionals({ view = "consultar", onViewChange }) {
  const { hasPermission, refreshSession } = useAuth();
  const creating = view === "cadastrar";
  const [editingId, setEditingId] = useState(null);
  const [professionalPage, setProfessionalPage] = useState({ professionals: [], total: 0 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [reload, setReload] = useState(0);

  const normalizedSearch = search.trim();
  const canEdit = hasPermission("professionals.update");
  const canChangeStatus = hasPermission("professionals.change_status");
  const editing = !creating && editingId !== null && canEdit;
  const handleFailure = useCallback((failure) => {
    if (failure.status === 403 && !failure.isCsrf) refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    function handleRouteChange() {
      const destination = resolveDestination(window.location.hash);
      if (destination.id !== "profissionais" || destination.view !== "cadastrar") return;
      setEditingId(null);
      dismissToast();
    }
    window.addEventListener("hashchange", handleRouteChange);
    return () => window.removeEventListener("hashchange", handleRouteChange);
  }, []);

  useEffect(() => {
    if (creating || editing) return undefined;

    let active = true;
    const timeoutId = setTimeout(() => {
      setLoading(true);
      setError("");
      let correctingPage = false;
      getProfessionals(page, PER_PAGE, normalizedSearch).then(
        (data) => {
          if (!active) return;
          setProfessionalPage({ professionals: data.professionals, total: data.total });
          const lastPage = Math.max(1, Math.ceil(data.total / PER_PAGE));
          if (page > lastPage) {
            correctingPage = true;
            setPage(lastPage);
          }
        },
        (failure) => {
          if (!active) return;
          setProfessionalPage({ professionals: [], total: 0 });
          setError(failure.message);
          handleFailure(failure);
        },
      ).finally(() => {
        if (active && !correctingPage) setLoading(false);
      });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timeoutId);
    };
  }, [creating, editing, handleFailure, normalizedSearch, page, reload]);

  function handleSearchChange(event) {
    const nextSearch = event.target.value;
    if (nextSearch.trim() !== normalizedSearch || page !== 1) {
      setLoading(true);
      setError("");
    }
    setSearch(nextSearch);
    setPage(1);
  }

  function handlePageChange(nextPage) {
    const totalPages = Math.max(1, Math.ceil(professionalPage.total / PER_PAGE));
    if (loading || !Number.isInteger(nextPage) || nextPage < 1
      || nextPage > totalPages || nextPage === page) return;
    setLoading(true);
    setError("");
    setPage(nextPage);
  }

  function backToList() {
    setLoading(true);
    setEditingId(null);
    setPage(1);
    setReload((current) => current + 1);
    onViewChange("consultar");
  }

  function handleSaved() {
    showSuccess(creating ? "Profissional cadastrado com sucesso." : "Profissional atualizado com sucesso.");
    backToList();
  }

  function handleStatusUpdated(updatedProfessional) {
    setProfessionalPage((current) => ({
      ...current,
      professionals: current.professionals.map((professional) => (
        professional.id === updatedProfessional.id ? updatedProfessional : professional
      )),
    }));
  }

  return {
    canChangeStatus,
    canEdit,
    creating,
    editing,
    editingId,
    error,
    handleFailure,
    handlePageChange,
    handleSearchChange,
    handleStatusUpdated,
    loading,
    onCancel: backToList,
    onEdit: (id) => { setError(""); dismissToast(); setEditingId(id); },
    onSaved: handleSaved,
    page,
    professionalPage,
    perPage: PER_PAGE,
    search,
  };
}
