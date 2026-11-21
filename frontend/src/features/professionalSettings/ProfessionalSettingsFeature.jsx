import { useEffect, useState } from "react";
import useUnsavedChanges from "../../hooks/useUnsavedChanges";
import { useAuth } from "../../hooks/useAuth";
import { showError, showSuccess } from "../../components/Toast/toastState.js";
import Button from "../../components/Button/Button";
import TextField from "../../components/TextField/TextField";
import { getProfessions, getSystemSettings, updateProfession, updateSystemSettings } from "../../services/api";
import "./styles/ProfessionalSettings.css";

export default function ProfessionalSettingsFeature() {
  const { hasPermission } = useAuth();
  const { clearUnsaved, markUnsaved } = useUnsavedChanges();
  const canViewProfessions = hasPermission("professions.view");
  const canUpdateProfessions = hasPermission("professions.update");
  const canViewSettings = hasPermission("system_settings.view");
  const canUpdateSettings = hasPermission("system_settings.update");
  const [professions, setProfessions] = useState([]);
  const [settings, setSettings] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState({
    require_registration_master: false,
    snapshot_max_age_days: 90,
  });
  const [settingsError, setSettingsError] = useState("");
  const [settingsFormError, setSettingsFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [professionErrors, setProfessionErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [savingSettings, setSavingSettings] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!active) return;
      setSettingsError("");
      setLoading(true);
      try {
        const [professionData, settingsData] = await Promise.all([
          canViewProfessions ? getProfessions() : Promise.resolve(null),
          canViewSettings ? getSystemSettings() : Promise.resolve(null),
        ]);
        if (!active) return;
        setProfessionErrors({});
        setSettingsFormError("");
        setProfessions(professionData?.professions ?? []);
        if (settingsData?.settings) {
          setSettings(settingsData.settings);
          setSettingsDraft({
            require_registration_master: settingsData.settings.require_registration_master,
            snapshot_max_age_days: settingsData.settings.snapshot_max_age_days,
          });
        }
      } catch (failure) {
        if (!active) return;
        setSettingsError(failure.message);
        showError(failure.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    Promise.resolve().then(() => { void load(); });
    return () => { active = false; };
  }, [canViewProfessions, canViewSettings, retry]);

  async function handleProfessionToggle(profession, nextValue) {
    if (updatingId !== null) return;
    setProfessionErrors((current) => ({ ...current, [profession.id]: undefined }));
    setUpdatingId(profession.id);
    setProfessions((current) => current.map((item) => (
      item.id === profession.id ? { ...item, registration_required: nextValue } : item
    )));
    try {
      const result = await updateProfession(profession.id, { registration_required: nextValue });
      setProfessions((current) => current.map((item) => (
        item.id === profession.id ? { ...item, ...result.profession } : item
      )));
      showSuccess("Configuração de registro atualizada.");
    } catch (failure) {
      setProfessions((current) => current.map((item) => (
        item.id === profession.id ? { ...item, registration_required: profession.registration_required } : item
      )));
      setProfessionErrors((current) => ({ ...current, [profession.id]: failure.message }));
    } finally {
      setUpdatingId(null);
    }
  }

  function updateSettingsDraft(field, value) {
    setSettingsDraft((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setSettingsFormError("");
    markUnsaved();
  }

  async function handleSettingsSubmit(event) {
    event.preventDefault();
    setSettingsFormError("");
    const errors = {};
    const days = Number(settingsDraft.snapshot_max_age_days);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      errors.snapshot_max_age_days = "Informe de 1 a 3650 dias.";
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingSettings(true);
    try {
      const result = await updateSystemSettings({
        require_registration_master: settingsDraft.require_registration_master,
        snapshot_max_age_days: days,
      });
      setSettings(result.settings);
      setSettingsDraft({
        require_registration_master: result.settings.require_registration_master,
        snapshot_max_age_days: result.settings.snapshot_max_age_days,
      });
      clearUnsaved();
      showSuccess("Configurações do sistema salvas.");
    } catch (failure) {
      if (failure.errors) setFieldErrors(failure.errors);
      setSettingsFormError(failure.message);
      showError(failure.message);
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <section className="settings-page" aria-labelledby="professions-title">
      <header className="settings-page__header">
        <div>
          <h2 id="professions-title">Profissões e registros</h2>
          <p className="settings-page__lead">
            Defina quais profissões exigem registro profissional. Medicina sempre exige registro.
          </p>
        </div>
      </header>

      {settingsError && <p className="settings-card__error" role="alert">
        {settingsError}
        <Button variant="secondary" disabled={loading}
          onClick={() => setRetry((current) => current + 1)}>
          Tentar novamente
        </Button>
      </p>}

      {canViewProfessions && <section className="settings-card" aria-labelledby="professions-list-title">
        <header className="settings-card__header">
          <h3 id="professions-list-title">Profissões</h3>
          {!canUpdateProfessions && <span className="settings-badge">Somente leitura</span>}
        </header>
        {loading ? (
          <p className="settings-card__empty" role="status">Carregando profissões...</p>
        ) : professions.length === 0 ? (
          <p className="settings-card__empty" role="status">Nenhuma profissão cadastrada.</p>
        ) : (
          <div className="settings-table__scroll" role="region" aria-label="Lista de profissões" tabIndex={0}>
            <table className="settings-table">
              <caption>Profissões e exigência de registro</caption>
              <thead>
                <tr>
                  <th scope="col">Profissão</th>
                  <th scope="col">Código</th>
                  <th scope="col">Conselhos</th>
                  <th scope="col">Status</th>
                  <th scope="col">Exige registro</th>
                </tr>
              </thead>
              <tbody>
                {professions.map((profession) => (
                  <tr key={profession.id}>
                    <td data-label="Profissão">{profession.name}</td>
                    <td data-label="Código"><code>{profession.code}</code></td>
                    <td data-label="Conselhos">
                      {profession.registration_bodies?.length
                        ? profession.registration_bodies.map((body) => body.code).join(", ")
                        : "—"}
                    </td>
                    <td data-label="Status">
                      <span className={`settings-badge ${profession.active ? "is-active" : "is-inactive"}`}>
                        {profession.active ? "Ativa" : "Inativa"}
                      </span>
                    </td>
                    <td data-label="Exige registro">
                      <label className="settings-checkbox">
                        <input type="checkbox" checked={profession.registration_required}
                          disabled={!canUpdateProfessions || profession.locked || updatingId !== null}
                          onChange={(event) => void handleProfessionToggle(profession, event.target.checked)} />
                        <span>{profession.registration_required ? "Obrigatório" : "Opcional"}</span>
                      </label>
                      {profession.locked && (
                        <span className="settings-field__hint">Medicina sempre exige registro.</span>
                      )}
                      {professionErrors[profession.id] && (
                        <span className="settings-row-error" role="alert">
                          {professionErrors[profession.id]}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}

      {!canViewProfessions && canViewSettings && (
        <p className="settings-page__notice" role="status">
          Você possui acesso somente às configurações do sistema.
        </p>
      )}

      {canViewSettings && (
        <form className="settings-card settings-form" onSubmit={handleSettingsSubmit}
          onChange={markUnsaved} aria-labelledby="system-settings-title">
          <header className="settings-card__header">
            <h3 id="system-settings-title">Configurações gerais</h3>
            {!canUpdateSettings && <span className="settings-badge">Somente leitura</span>}
          </header>
          {settingsFormError && <p className="settings-card__error" role="alert">{settingsFormError}</p>}
          {settings?.updated_at && (
            <p className="settings-field__hint">
              Atualizado em {new Date(settings.updated_at).toLocaleString("pt-BR")}.
            </p>
          )}
          <div className="settings-form__grid">
            <label className="settings-field settings-field--wide">
              <span>Exigência global de registro</span>
              <label className="settings-checkbox">
                <input type="checkbox" checked={settingsDraft.require_registration_master}
                  disabled={!canUpdateSettings || savingSettings}
                  onChange={(event) => updateSettingsDraft(
                    "require_registration_master", event.target.checked,
                  )} />
                <span>Exigir registro em todas as profissões</span>
              </label>
              <span className="settings-field__hint">
                Quando ativada, todo cadastro precisa de registro em uma qualificação. A exigência
                específica de cada profissão continua valendo com este bloqueio desativado.
              </span>
            </label>
            <label className="settings-field">
              <span>Validade máxima do snapshot (dias)</span>
              <TextField type="number" min={1} max={3650}
                value={String(settingsDraft.snapshot_max_age_days)}
                disabled={!canUpdateSettings || savingSettings}
                onChange={(event) => updateSettingsDraft(
                  "snapshot_max_age_days", event.target.value,
                )}
                aria-invalid={Boolean(fieldErrors.snapshot_max_age_days)} />
              {fieldErrors.snapshot_max_age_days && (
                <span className="settings-field__error" role="alert">{fieldErrors.snapshot_max_age_days}</span>
              )}
            </label>
          </div>
          {canUpdateSettings && (
            <div className="settings-card__actions">
              <Button type="submit" disabled={savingSettings}>
                {savingSettings ? "Salvando..." : "Salvar configurações"}
              </Button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
