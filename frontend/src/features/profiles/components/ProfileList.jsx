import Button from "../../../components/Button/Button";
import SearchField from "../../../components/SearchField/SearchField";
import "../styles/Profiles.css";

export default function ProfileList({ onEdit, canEdit = false, list }) {
  const { error, handleRetry, loading, onSearchChange, search, searchInput, visibleProfiles } = list;
  return <div className="profile-list">
    <header className="profile-list__header">
      <h2 id="profiles-title">Consultar perfis</h2>
      <label className="profile-list__search">
        <span className="profiles__sr-only">Pesquisar perfil</span>
        <SearchField ref={searchInput} value={search} placeholder="Pesquisar perfil" onChange={onSearchChange} />
      </label>
    </header>
    <p className="profile-list__count" role="status" aria-atomic="true">
      {loading ? "Atualizando resultados..." : error ? "Resultados indisponíveis" :
        `${visibleProfiles.length} ${visibleProfiles.length === 1 ? "resultado" : "resultados"}`}
    </p>
    <div className="profile-list__results" aria-busy={loading}>
      {loading ? <p role="status">Carregando perfis...</p> : error ? <div>
        <p className="profiles__error" role="alert">{error}</p>
        <Button variant="secondary" onClick={handleRetry}>Tentar novamente</Button>
      </div> : visibleProfiles.length === 0 ? <p role="status">
        {search.trim() ? "Nenhum perfil corresponde à pesquisa." : "Nenhum perfil encontrado."}
      </p> : <div className="profile-list__wrapper" role="region" aria-labelledby="profiles-title" tabIndex={0}>
        <table className="profile-list__table" role="table" aria-labelledby="profiles-title">
          <caption className="profiles__sr-only">Lista de perfis</caption>
          <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Nome</th><th role="columnheader" scope="col">Status</th>{canEdit && <th role="columnheader" scope="col">Ações</th>}</tr></thead>
          <tbody role="rowgroup">{visibleProfiles.map((profile) => <tr role="row" key={profile.id}>
            <td role="cell" data-label="Nome">{profile.name}</td>
            <td role="cell" data-label="Status"><span className={`profile-list__status profile-list__status--${profile.is_active ? "active" : "inactive"}`}>
              {profile.is_active ? "Ativo" : "Inativo"}
            </span></td>
            {canEdit && <td role="cell" data-label="Ações"><Button className="profile-list__edit" variant="secondary"
              aria-label={`Editar ${profile.name}`} onClick={() => onEdit(profile.id)}>Editar</Button></td>}
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </div>;
}
