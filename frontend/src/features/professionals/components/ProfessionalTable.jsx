import Button from "../../../components/Button/Button";
import "../styles/ProfessionalList.css";

export default function ProfessionalTable({ professionals, onEdit, canEdit, status }) {
  const { canChangeStatus, changeStatus, updatingStatusId } = status;
  const hasActions = canEdit || canChangeStatus;

  return (
    <div className="professional-list__scroll" role="region" aria-labelledby="professionals-title" tabIndex={0}>
      <table className="professional-list__table" aria-labelledby="professionals-title">
        <caption>Lista de profissionais</caption>
        <thead>
          <tr>
            <th scope="col">Registro</th>
            <th scope="col">Nome</th>
            <th scope="col">Contato</th>
            <th scope="col">Usuário</th>
            <th scope="col">Status</th>
            {hasActions && <th scope="col">Ações</th>}
          </tr>
        </thead>
        <tbody>
          {professionals.map((professional) => (
            <tr key={professional.id}>
              <td data-label="Registro"><span className="professional-list__registration">{professional.registration_number}</span></td>
              <td data-label="Nome"><span className="professional-list__name">{professional.full_name}</span></td>
              <td data-label="Contato">
                <span className="professional-list__contact">{professional.phone || "—"}</span>
                {professional.email && <span className="professional-list__contact">{professional.email}</span>}
              </td>
              <td data-label="Usuário">{professional.user?.username ?? "—"}</td>
              <td data-label="Status">
                <span className={`professional-list__status ${professional.is_active
                  ? "professional-list__status--active" : "professional-list__status--inactive"}`}>
                  {professional.is_active ? "Ativo" : "Inativo"}
                </span>
              </td>
              {hasActions && <td data-label="Ações">
                <div className="professional-list__actions">
                  {canEdit && <Button variant="secondary" onClick={() => onEdit(professional.id)}>Editar</Button>}
                  {canChangeStatus && (
                    <Button variant="secondary" disabled={updatingStatusId !== null}
                      onClick={() => changeStatus(professional)}>
                      {professional.is_active ? "Inativar" : "Reativar"}
                    </Button>
                  )}
                </div>
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
