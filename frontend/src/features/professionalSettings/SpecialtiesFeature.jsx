import { useEffect, useMemo, useState } from "react";
import useUnsavedChanges from "../../hooks/useUnsavedChanges";
import { useAuth } from "../../hooks/useAuth";
import { showError, showSuccess } from "../../components/Toast/toastState.js";
import Button from "../../components/Button/Button";
import SelectField from "../../components/SelectField/SelectField";
import TextField from "../../components/TextField/TextField";
import {
  createSpecialty,
  getProfessions,
  getSpecialties,
  updateSpecialty,
  updateSpecialtyStatus,
} from "../../services/api";
import "./styles/ProfessionalSettings.css";

const EMPTY_DRAFT = { profession_id: "", code: "", name: "", description: "" };

function emptyErrors() {
  return {};
}

function validateDraft(draft) {
  const errors = {};
  if (!draft.profession_id) errors.profession_id = "Selecione a profissão.";
  if (!String(draft.code ?? "").trim()) errors.code = "Informe o código da especialidade.";
  else if (!/^[A-Z0-9_.-]+$/u.test(String(draft.code).trim().toLocaleUpperCase("pt-BR"))) {
    errors.code = "Use letras, números, _, . ou - no código.";
  }
  if (!String(draft.name ?? "").trim()) errors.name = "Informe o nome da especialidade.";
  return errors;
}

export default function SpecialtiesFeature() {
  const { hasPermission } = useAuth();
  const { clearUnsaved, confirmDiscard, markUnsaved } = useUnsavedChanges();
  const canCreate = hasPermission("specialties.create");
  const canEdit = hasPermission("specialties.update");
  const canChangeStatus = hasPermission("specialties.change_status");
  const canWrite = canCreate || canEdit || canChangeStatus;
  const [professions, setProfessions] = useState([]);
  const [specialties, setSpecialties] = useState([]);
  const [professionFilter, setProfessionFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState(null);
  const [fieldErrors, setFieldErrors] = useState(emptyErrors());
  const [formError, setFormError] = useState("");
  const [statusErrors, setStatusErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [retry, setRetry] = useState(0);

  async function load() {
    setLoading(true);
    setLoadError("");
    setStatusErrors({});
    try {
      const [specialtyData, professionData] = await Promise.all([
        getSpecialties(),
        hasPermission("professions.view") ? getProfessions() : Promise.resolve(null),
      ]);
      setSpecialties(specialtyData.specialties ?? []);
      setProfessions(professionData?.professions ?? []);
    } catch (failure) {
      setLoadError(failure.message);
      showError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.resolve().then(() => void load());
  }, [retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const professionOptions = useMemo(() => {
    const options = new Map();
    for (const specialty of specialties) {
      if (specialty.profession) options.set(specialty.profession.id, specialty.profession);
    }
    for (const profession of professions) options.set(profession.id, profession);
    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  }, [professions, specialties]);

  const visible = professionFilter
    ? specialties.filter((item) => String(item.profession_id) === String(professionFilter))
    : specialties;

  async function startEdit(specialty) {
    if (!(await confirmDiscard(() => {}))) return;
    setEditingId(specialty.id);
    setDraft({
      profession_id: String(specialty.profession_id),
      code: specialty.code,
      name: specialty.name,
      description: specialty.description ?? "",
    });
    setFieldErrors(emptyErrors());
    setFormError("");
  }

  async function startCreate() {
    if (!(await confirmDiscard(() => {}))) return;
    setEditingId(null);
    setDraft({ ...EMPTY_DRAFT, profession_id: String(professionFilter ?? "") });
    setFieldErrors(emptyErrors());
    setFormError("");
  }

  async function cancelEdit() {
    await confirmDiscard(() => {
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
      setFieldErrors(emptyErrors());
      setFormError("");
    });
  }

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setFormError("");
    markUnsaved();
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const errors = validateDraft(draft);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    setFormError("");
    try {
      const payload = {
        profession_id: Number(draft.profession_id),
        code: draft.code.trim(),
        name: draft.name.trim(),
        description: draft.description.trim() || null,
      };
      if (editingId) await updateSpecialty(editingId, payload);
      else await createSpecialty(payload);
      clearUnsaved();
      setEditingId(null);
      setDraft(EMPTY_DRAFT);
      showSuccess(editingId
        ? "Especialidade atualizada com sucesso."
        : "Especialidade cadastrada com sucesso.");
      await load();
    } catch (failure) {
      if (failure.errors) setFieldErrors(failure.errors);
      else setFormError(failure.message);
      showError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(specialty) {
    if (updatingId !== null) return;
    setStatusErrors((current) => ({ ...current, [specialty.id]: undefined }));
    setUpdatingId(specialty.id);
    try {
      const result = await updateSpecialtyStatus(specialty.id, !specialty.active);
      setSpecialties((current) => current.map((item) => (
        item.id === specialty.id ? { ...item, ...result.specialty } : item
      )));
      showSuccess(specialty.active
        ? "Especialidade inativada. Ela não aparecerá em novos vínculos."
        : "Especialidade reativada.");
    } catch (failure) {
      setStatusErrors((current) => ({ ...current, [specialty.id]: failure.message }));
      showError(failure.message);
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="settings-page" aria-labelledby="specialties-title">
      <header className="settings-page__header">
        <div>
          <h2 id="specialties-title">Especialidades</h2>
          <p className="settings-page__lead">
            Cadastre especialidades por profissão. Especialidades inativas ficam disponíveis apenas
            para vínculos já existentes.
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => void startCreate()} disabled={saving}>Nova especialidade</Button>
        )}
      </header>

      {loadError && <p className="settings-card__error" role="alert">
        {loadError}
        <Button variant="secondary" onClick={() => setRetry((current) => current + 1)}>
          Tentar novamente
        </Button>
      </p>}

      {(canCreate || canEdit) && (editingId !== null || draft.profession_id || draft.code || draft.name) && (
        <form className="settings-card settings-form" onSubmit={handleSubmit}
          onChange={markUnsaved} noValidate aria-label={editingId ? "Editar especialidade" : "Nova especialidade"}>
          <h3>{editingId ? "Editar especialidade" : "Nova especialidade"}</h3>
          {formError && <p className="settings-card__error" role="alert">{formError}</p>}
          <div className="settings-form__grid">
            <label className="settings-field">
              <span>Profissão</span>
              <SelectField value={draft.profession_id} disabled={saving}
                onChange={(event) => updateDraft("profession_id", event.target.value)}
                aria-invalid={Boolean(fieldErrors.profession_id)}>
                <option value="">Selecione</option>
                {professionOptions.map((profession) => (
                  <option key={profession.id} value={profession.id}>{profession.name}</option>
                ))}
              </SelectField>
              {fieldErrors.profession_id && <span className="settings-field__error" role="alert">{fieldErrors.profession_id}</span>}
            </label>
            <label className="settings-field">
              <span>Código</span>
              <TextField value={draft.code} maxLength={40} disabled={saving}
                onChange={(event) => updateDraft("code", event.target.value)}
                aria-invalid={Boolean(fieldErrors.code)} />
              {fieldErrors.code && <span className="settings-field__error" role="alert">{fieldErrors.code}</span>}
            </label>
            <label className="settings-field">
              <span>Nome</span>
              <TextField value={draft.name} maxLength={120} disabled={saving}
                onChange={(event) => updateDraft("name", event.target.value)}
                aria-invalid={Boolean(fieldErrors.name)} />
              {fieldErrors.name && <span className="settings-field__error" role="alert">{fieldErrors.name}</span>}
            </label>
            <label className="settings-field settings-field--wide">
              <span>Descrição</span>
              <TextField value={draft.description ?? ""} maxLength={255} disabled={saving}
                onChange={(event) => updateDraft("description", event.target.value)} />
            </label>
          </div>
          <div className="settings-card__actions">
            <Button variant="secondary" onClick={() => void cancelEdit()} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? "Salvando..." : "Salvar especialidade"}</Button>
          </div>
        </form>
      )}

      <section className="settings-card" aria-labelledby="specialties-list-title">
        <header className="settings-card__header">
          <h3 id="specialties-list-title">Especialidades cadastradas</h3>
          <label className="settings-field settings-field--inline">
            <span>Profissão</span>
            <SelectField value={professionFilter} disabled={loading}
              onChange={(event) => {
                if (dirtyDraft()) void confirmDiscard(() => setProfessionFilter(event.target.value));
                else setProfessionFilter(event.target.value);
              }}>
              <option value="">Todas</option>
              {professionOptions.map((profession) => (
                <option key={profession.id} value={profession.id}>{profession.name}</option>
              ))}
            </SelectField>
          </label>
        </header>

        {loading ? (
          <p className="settings-card__empty" role="status">Carregando especialidades...</p>
        ) : visible.length === 0 ? (
          <p className="settings-card__empty" role="status">Nenhuma especialidade encontrada.</p>
        ) : (
          <div className="settings-table__scroll" role="region" aria-label="Lista de especialidades" tabIndex={0}>
            <table className="settings-table">
              <caption>Especialidades por profissão</caption>
              <thead>
                <tr>
                  <th scope="col">Especialidade</th>
                  <th scope="col">Código</th>
                  <th scope="col">Profissão</th>
                  <th scope="col">Origem</th>
                  <th scope="col">Status</th>
                  {(canEdit || canChangeStatus) && <th scope="col">Ações</th>}
                </tr>
              </thead>
              <tbody>
                {visible.map((specialty) => (
                  <tr key={specialty.id}>
                    <td data-label="Especialidade">{specialty.name}</td>
                    <td data-label="Código"><code>{specialty.code}</code></td>
                    <td data-label="Profissão">{specialty.profession?.name ?? "—"}</td>
                    <td data-label="Origem">{specialty.catalog_id ? "Catálogo" : "Manual"}</td>
                    <td data-label="Status">
                      <span className={`settings-badge ${specialty.active ? "is-active" : "is-inactive"}`}>
                        {specialty.active ? "Ativa" : "Inativa"}
                      </span>
                    </td>
                    {(canEdit || canChangeStatus) && (
                      <td data-label="Ações">
                        <div className="settings-table__actions">
                          {canEdit && (
                            <Button variant="secondary" onClick={() => void startEdit(specialty)}>Editar</Button>
                          )}
                          {canChangeStatus && (
                            <Button variant="secondary" disabled={updatingId !== null}
                              onClick={() => void handleStatus(specialty)}>
                              {specialty.active ? "Inativar" : "Reativar"}
                            </Button>
                          )}
                        </div>
                        {statusErrors[specialty.id] && (
                          <span className="settings-row-error" role="alert">
                            {statusErrors[specialty.id]}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!canWrite && (
        <p className="settings-page__notice" role="status">
          Você possui acesso somente de consulta às especialidades.
        </p>
      )}
    </section>
  );

  function dirtyDraft() {
    return Boolean(draft.code || draft.name || draft.description || editingId !== null);
  }
}
