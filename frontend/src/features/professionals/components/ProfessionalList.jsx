import Button from "../../../components/Button/Button";
import SearchField from "../../../components/SearchField/SearchField";
import "../styles/ProfessionalList.css";

export default function ProfessionalList({
  loading, error, message, page, total, perPage, search = "",
  onSearchChange, onPageChange, tableContent, status,
}) {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const { statusError, statusMessage } = status ?? {};

  return (
    <>
      <header className="professionals__header professional-list__header">
        <h2 id="professionals-title">Consultar profissionais</h2>
        <label className="professional-list__search">
          <svg className="professional-list__search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 5 5" />
          </svg>
          <span className="professionals__sr-only">Pesquisar profissional</span>
          <SearchField value={search} placeholder="Pesquisar profissional" onChange={onSearchChange} />
        </label>
      </header>

      <div className="professional-list__count" role="status" aria-atomic="true">
        {loading ? "Atualizando resultados..." : error ? "Resultados indisponíveis" : (
          `${total} ${total === 1 ? "resultado" : "resultados"}`
        )}
      </div>
      {message && <p className="professionals__success" role="status" aria-live="polite">{message}</p>}
      {statusMessage && <p className="professionals__success" role="status" aria-live="polite">{statusMessage}</p>}
      {statusError && <p className="professionals__error" role="alert">{statusError}</p>}

      <div className="professional-list__results" aria-busy={loading}>
        {loading ? (
          <p className="professional-list__message" role="status">Carregando profissionais...</p>
        ) : error ? (
          <p className="professional-list__message professionals__error" role="alert">{error}</p>
        ) : total === 0 ? (
          <p className="professional-list__message" role="status">
            {search.trim() ? "Nenhum profissional corresponde à pesquisa." : "Nenhum profissional encontrado."}
          </p>
        ) : (
          <div className="professional-list__wrapper">{tableContent}</div>
        )}
      </div>

      {totalPages > 1 && (
        <nav className="professional-list__pagination" aria-label="Paginação de profissionais">
          <Button variant="secondary" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>
            Anterior
          </Button>
          <span role="status" aria-atomic="true">
            {loading ? "Atualizando página..." : `Página ${page} de ${totalPages}`}
          </span>
          <Button variant="secondary" disabled={loading || page >= totalPages} onClick={() => onPageChange(page + 1)}>
            Próxima
          </Button>
        </nav>
      )}
    </>
  );
}
