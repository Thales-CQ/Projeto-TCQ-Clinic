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
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      getProfessions(),
      canViewSettings ? getSystemSettings() : Promise.resolve(null),
    ]).then(
      ([professionData, settingsData]) => {
        if (!active) return;
        setProfessions(professionData.professions ?? []);
        if (settingsData?.settings) {
          setSettings(settingsData.settings);
          setSettingsDraft({
            require_registration_master: settingsData.settings.require_registration_master,
            snapshot_max_age_days: settingsData.settings.snapshot_max_age_days,
          });
        }
      },
      (failure) => {
        if (!active) return;
        setSettingsError(failure.message);
        showError(failure.message);
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canViewSettings]);

  async function handleProfessionToggle(profession, nextValue) {
    if (updatingId !== null) return;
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
      showError(failure.message);
    } finally {
      setUpdatingId(null);
    }
  }

  function updateSettingsDraft(field, value) {
    setSettingsDraft((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    markUnsaved();
  }

  async function handleSettingsSubmit(event) {
    event.preventDefault();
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

      {settingsError && <p className="settings-card__error" role="alert">{settingsError}</p>}

      <section className="settings-card" aria-labelledby="professions-list-title">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canViewSettings && (
        <form className="settings-card settings-form" onSubmit={handleSettingsSubmit}
          onChange={markUnsaved} aria-labelledby="system-settings-title">
          <header className="settings-card__header">
            <h3 id="system-settings-title">Configurações gerais</h3>
            {!canUpdateSettings && <span className="settings-badge">Somente leitura</span>}
          </header>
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
                <span>Bloquear cadastros sem registro quando a profissão exigir</span>
              </label>
              <span className="settings-field__hint">
                A exigência por profissão continua registrada mesmo com este bloqueio desativado.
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
