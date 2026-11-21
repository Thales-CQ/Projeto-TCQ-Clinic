import { useEffect, useState } from "react";
import useUnsavedChanges from "../../hooks/useUnsavedChanges";
import { useAuth } from "../../hooks/useAuth";
import { showError, showSuccess } from "../../components/Toast/toastState.js";
import Button from "../../components/Button/Button";
import SelectField from "../../components/SelectField/SelectField";
import TextField from "../../components/TextField/TextField";
import {
  configureReferenceCatalog,
  getReferenceCatalogItems,
  getReferenceCatalogs,
  refreshReferenceCatalog,
} from "../../services/api";
import { CATALOG_SOURCE_OPTIONS, labelForCatalogType } from "./catalogOptions";
import "./styles/ProfessionalSettings.css";

function configFrom(catalog) {
  return {
    source_url: catalog.source_url ?? "",
    identity_key: catalog.identity_key ?? "code",
    active: catalog.active !== false,
    field_map_text: JSON.stringify(catalog.field_map ?? {}, null, 2),
  };
}

export default function ReferenceCatalogsFeature() {
  const { hasPermission } = useAuth();
  const { clearUnsaved, confirmDiscard, markUnsaved } = useUnsavedChanges();
  const canConfigure = hasPermission("reference_catalogs.configure");
  const canRefresh = hasPermission("reference_catalogs.refresh");
  const [catalogs, setCatalogs] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [configOverrides, setConfigOverrides] = useState({});
  const [configError, setConfigError] = useState("");
  const [configErrors, setConfigErrors] = useState({});
  const [savingConfig, setSavingConfig] = useState(false);
  const [source, setSource] = useState("local");
  const [recordsText, setRecordsText] = useState("[]");
  const [dryRun, setDryRun] = useState(true);
  const [report, setReport] = useState(null);
  const [refreshResult, setRefreshResult] = useState(null);
  const [refreshError, setRefreshError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [items, setItems] = useState([]);
  const [itemsTotal, setItemsTotal] = useState(0);
  const [itemsError, setItemsError] = useState("");
  const [itemsRetry, setItemsRetry] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage] = useState(20);
  const [itemsLoading, setItemsLoading] = useState(true);

  const selected = catalogs.find((item) => item.id === selectedId) ?? null;
  const config = selected
    ? { ...configFrom(selected), ...(configOverrides[selected.id] ?? {}) }
    : null;
  const totalPages = Math.max(1, Math.ceil(itemsTotal / perPage));

  async function loadCatalogs() {
    setLoading(true);
    setLoadError("");
    setConfigError("");
    try {
      const data = await getReferenceCatalogs();
      const list = data.reference_catalogs ?? [];
      setCatalogs(list);
      setSelectedId((current) => (
        list.some((item) => item.id === current) ? current : list[0]?.id ?? null
      ));
    } catch (failure) {
      setLoadError(failure.message);
      showError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    Promise.resolve().then(() => void loadCatalogs());
  }, [retry]);

  useEffect(() => {
    if (selectedId === null) return undefined;
    let active = true;
    getReferenceCatalogItems(selectedId, { page, perPage }).then(
      (data) => {
        if (!active) return;
        setItemsError("");
        setItems(data.items ?? []);
        setItemsTotal(data.total ?? 0);
      },
      (failure) => { if (active) setItemsError(failure.message); },
    ).finally(() => { if (active) setItemsLoading(false); });
    return () => { active = false; };
  }, [selectedId, page, perPage, itemsRetry]);

  async function selectCatalog(nextId) {
    const proceed = await confirmDiscard(() => {});
    if (!proceed) return;
    setSelectedId(Number(nextId));
    setPage(1);
    setItemsLoading(true);
    setConfigOverrides({});
    setReport(null);
    setRefreshResult(null);
    setRefreshError("");
    setConfigError("");
    setItemsError("");
    setSource("local");
    setRecordsText("[]");
    setDryRun(true);
  }

  function updateConfig(field, value) {
    setConfigOverrides((current) => ({
      ...current,
      [selectedId]: { ...(current[selectedId] ?? {}), [field]: value },
    }));
    setConfigErrors((current) => ({ ...current, [field]: undefined }));
    setConfigError("");
    markUnsaved();
  }

  async function handleConfigSubmit(event) {
    event.preventDefault();
    setConfigError("");
    if (!config || selectedId === null) return;
    const errors = {};
    let fieldMap = null;
    try {
      fieldMap = JSON.parse(config.field_map_text || "{}");
      if (!fieldMap || typeof fieldMap !== "object" || Array.isArray(fieldMap)) {
        errors.field_map_text = "O mapeamento deve ser um objeto JSON.";
      }
    } catch {
      errors.field_map_text = "Informe um JSON válido.";
    }
    if (!config.identity_key.trim()) errors.identity_key = "Informe a chave de identidade.";
    setConfigErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSavingConfig(true);
    try {
      const result = await configureReferenceCatalog(selectedId, {
        source_url: config.source_url.trim() || null,
        identity_key: config.identity_key.trim(),
        field_map: fieldMap,
        active: config.active,
      });
      setCatalogs((current) => current.map((item) => (
        item.id === selectedId ? { ...item, ...result.reference_catalog } : item
      )));
      setConfigOverrides((current) => ({ ...current, [selectedId]: {} }));
      clearUnsaved();
      showSuccess("Configuração do catálogo salva.");
    } catch (failure) {
      if (failure.errors) setConfigErrors(failure.errors);
      setConfigError(failure.message);
      showError(failure.message);
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleRefresh() {
    if (selectedId === null) return;
    setRefreshing(true);
    setRefreshError("");
    setReport(null);
    setRefreshResult(null);
    try {
      const payload = { source, dry_run: dryRun };
      if (source === "inline") payload.records = JSON.parse(recordsText);
      const result = await refreshReferenceCatalog(selectedId, payload);
      if (result.dry_run) setReport(result.report);
      else {
        setRefreshResult(result.result);
        setItemsLoading(true);
        setItemsRetry((current) => current + 1);
        await loadCatalogs();
      }
      showSuccess(dryRun
        ? "Simulação concluída. Nenhum dado foi alterado."
        : "Atualização aplicada sem sobrescrever registros existentes.");
    } catch (failure) {
      const message = failure instanceof SyntaxError
        ? "Informe uma lista JSON válida em registros."
        : failure.message;
      setRefreshError(message);
      showError(message);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section className="settings-page" aria-labelledby="catalogs-title">
      <header className="settings-page__header">
        <div>
          <h2 id="catalogs-title">Catálogos de referência</h2>
          <p className="settings-page__lead">
            Catálogos usados por diagnósticos, procedimentos e especialidades. A atualização somente
            adiciona registros ausentes: divergências são exibidas para revisão, nunca sobrescritas.
          </p>
        </div>
      </header>

      {loadError && <p className="settings-card__error" role="alert">
        {loadError}
        <Button variant="secondary" onClick={() => setRetry((current) => current + 1)}>
          Tentar novamente
        </Button>
      </p>}
      {loading && <p className="settings-card__empty" role="status">Carregando catálogos...</p>}
      {!loading && catalogs.length === 0 && (
        <p className="settings-card__empty" role="status">Nenhum catálogo cadastrado.</p>
      )}

      {!loading && catalogs.length > 0 && (
        <div className="catalog-layout">
          <nav className="settings-card catalog-list" aria-label="Catálogos disponíveis">
            <h3>Catálogos</h3>
            <ul>
              {catalogs.map((catalog) => (
                <li key={catalog.id}>
                  <button type="button" className="catalog-list__item"
                    aria-current={catalog.id === selectedId ? "true" : undefined}
                    onClick={() => void selectCatalog(catalog.id)}>
                    <span>{labelForCatalogType(catalog.type)}</span>
                    <span className="catalog-list__meta">
                      {catalog.item_count} {catalog.item_count === 1 ? "item" : "itens"}
                      {catalog.active ? "" : " · inativo"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {selected && config && (
            <div className="catalog-detail">
              <section className="settings-card" aria-labelledby="catalog-overview-title">
                <header className="settings-card__header">
                  <h3 id="catalog-overview-title">{selected.name}</h3>
                  <span className={`settings-badge ${selected.active ? "is-active" : "is-inactive"}`}>
                    {selected.active ? "Ativo" : "Inativo"}
                  </span>
                </header>
                <dl className="catalog-detail__facts">
                  <div><dt>Origem informada</dt><dd>{selected.source_url || "Não informada"}</dd></div>
                  <div><dt>Chave de identidade</dt><dd><code>{selected.identity_key}</code></dd></div>
                  <div><dt>Estratégia</dt><dd>{selected.merge_strategy}</dd></div>
                  <div>
                    <dt>Última atualização</dt>
                    <dd>{selected.last_refreshed_at
                      ? new Date(selected.last_refreshed_at).toLocaleString("pt-BR")
                      : "Nunca atualizado"}</dd>
                  </div>
                </dl>
              </section>

              <form className="settings-card settings-form" onSubmit={handleConfigSubmit}
                onChange={markUnsaved} aria-labelledby="catalog-config-title">
                <header className="settings-card__header">
                  <h3 id="catalog-config-title">Configuração</h3>
                  {!canConfigure && <span className="settings-badge">Somente leitura</span>}
                </header>
                {configError && <p className="settings-card__error" role="alert">{configError}</p>}
                <div className="settings-form__grid">
                  <label className="settings-field settings-field--wide">
                    <span>URL de origem (API HTTPS permitida)</span>
                    <TextField value={config.source_url} disabled={!canConfigure || savingConfig}
                      onChange={(event) => updateConfig("source_url", event.target.value)} />
                  </label>
                  <label className="settings-field">
                    <span>Chave de identidade</span>
                    <TextField value={config.identity_key} disabled={!canConfigure || savingConfig}
                      onChange={(event) => updateConfig("identity_key", event.target.value)}
                      aria-invalid={Boolean(configErrors.identity_key)} />
                    {configErrors.identity_key && (
                      <span className="settings-field__error" role="alert">{configErrors.identity_key}</span>
                    )}
                  </label>
                  <label className="settings-field">
                    <span>Status</span>
                    <SelectField value={config.active ? "true" : "false"}
                      disabled={!canConfigure || savingConfig}
                      onChange={(event) => updateConfig("active", event.target.value === "true")}>
                      <option value="true">Ativo</option>
                      <option value="false">Inativo</option>
                    </SelectField>
                  </label>
                  <label className="settings-field settings-field--wide">
                    <span>Mapeamento de campos (JSON)</span>
                    <textarea className="settings-textarea" rows={5} value={config.field_map_text}
                      disabled={!canConfigure || savingConfig}
                      onChange={(event) => updateConfig("field_map_text", event.target.value)}
                      aria-invalid={Boolean(configErrors.field_map_text)} />
                    {configErrors.field_map_text && (
                      <span className="settings-field__error" role="alert">{configErrors.field_map_text}</span>
                    )}
                  </label>
                </div>
                {canConfigure && (
                  <div className="settings-card__actions">
                    <Button type="submit" disabled={savingConfig}>
                      {savingConfig ? "Salvando..." : "Salvar configuração"}
                    </Button>
                  </div>
                )}
              </form>

              {canRefresh && (
                <section className="settings-card" aria-labelledby="catalog-refresh-title">
                  <header className="settings-card__header">
                    <h3 id="catalog-refresh-title">Atualizar catálogo</h3>
                  </header>
                  <p className="settings-field__hint">
                    A simulação mostra o que seria adicionado e não grava nada. Divergências e registros
                    inválidos são listados para revisão manual. A origem remota usa a URL HTTPS
                    configurada acima e permite somente os hosts autorizados pelo sistema.
                  </p>
                  <div className="settings-form__grid">
                    <label className="settings-field">
                      <span>Origem dos registros</span>
                      <SelectField value={source} disabled={refreshing}
                        onChange={(event) => setSource(event.target.value)}>
                        {CATALOG_SOURCE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </SelectField>
                    </label>
                    {source === "remote" && (
                      <p className="settings-field__hint settings-field--wide">
                        URL configurada: {config.source_url || "nenhuma. Salve uma URL HTTPS antes de continuar."}
                      </p>
                    )}
                    <label className="settings-checkbox settings-checkbox--field">
                      <input type="checkbox" checked={dryRun} disabled={refreshing}
                        onChange={(event) => setDryRun(event.target.checked)} />
                      <span>Simular sem gravar (dry-run)</span>
                    </label>
                    {source === "inline" && (
                      <label className="settings-field settings-field--wide">
                        <span>Registros (JSON)</span>
                        <textarea className="settings-textarea" rows={6} value={recordsText}
                          disabled={refreshing}
                          onChange={(event) => setRecordsText(event.target.value)} />
                      </label>
                    )}
                  </div>
                  {refreshError && <p className="settings-card__error" role="alert">{refreshError}</p>}
                  <div className="settings-card__actions">
                    <Button onClick={() => void handleRefresh()} disabled={refreshing}>
                      {refreshing ? "Processando..." : dryRun ? "Simular atualização" : "Aplicar atualização"}
                    </Button>
                  </div>

                  {(report || refreshResult) && (
                    <div className="catalog-report" role="status" aria-live="polite">
                      <h4>{report ? "Resultado da simulação" : "Resultado da aplicação"}</h4>
                      <ul className="catalog-report__counts">
                        <li><strong>{report ? report.added_count : refreshResult.added_count}</strong> adicionados</li>
                        <li><strong>{report ? report.unchanged_count : refreshResult.unchanged_count}</strong> inalterados</li>
                        <li><strong>{report ? report.conflict_count : refreshResult.conflict_count}</strong> divergentes</li>
                        <li><strong>{report ? report.invalid_count : refreshResult.invalid_count}</strong> inválidos</li>
                      </ul>
                      {report?.conflicts?.length > 0 && (
                        <p className="catalog-report__detail">
                          Divergências (não alteradas): {report.conflicts.slice(0, 10).join(", ")}
                          {report.conflicts.length > 10 ? "…" : ""}
                        </p>
                      )}
                      {report?.invalid?.length > 0 && (
                        <p className="catalog-report__detail">
                          Inválidos: {report.invalid.slice(0, 10)
                            .map((item) => item.key ?? `índice ${item.index}`).join(", ")}
                          {report.invalid.length > 10 ? "…" : ""}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              )}

              <section className="settings-card" aria-labelledby="catalog-items-title">
                <header className="settings-card__header">
                  <h3 id="catalog-items-title">Itens importados</h3>
                  <span className="settings-field__hint">{itemsTotal} itens</span>
                </header>
                {itemsError && <p className="settings-card__error" role="alert">
                  {itemsError}
                  <Button variant="secondary" onClick={() => {
                    setItemsLoading(true);
                    setItemsRetry((current) => current + 1);
                  }}>
                    Tentar novamente
                  </Button>
                </p>}
                {itemsLoading ? (
                  <p className="settings-card__empty" role="status">Carregando itens...</p>
                ) : items.length === 0 ? (
                  <p className="settings-card__empty" role="status">
                    Nenhum item importado. Execute uma simulação e aplique a atualização.
                  </p>
                ) : (
                  <>
                    <ul className="catalog-items">
                      {items.map((item) => (
                        <li key={item.source_key}>
                          <code>{item.source_key}</code>
                          <span>{item.payload.description ?? item.payload.name ?? "—"}</span>
                          {selected.type === "specialties" && item.payload.profession_code && (
                            <span>profissão: {item.payload.profession_code}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                    {totalPages > 1 && (
                      <nav className="settings-pagination" aria-label="Paginação de itens do catálogo">
                        <Button variant="secondary" disabled={page <= 1 || itemsLoading}
                          onClick={() => {
                            setItemsError("");
                            setItemsLoading(true);
                            setPage((current) => current - 1);
                          }}>
                          Anterior
                        </Button>
                        <span role="status">Página {page} de {totalPages}</span>
                        <Button variant="secondary" disabled={page >= totalPages || itemsLoading}
                          onClick={() => {
                            setItemsError("");
                            setItemsLoading(true);
                            setPage((current) => current + 1);
                          }}>
                          Próxima
                        </Button>
                      </nav>
                    )}
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
