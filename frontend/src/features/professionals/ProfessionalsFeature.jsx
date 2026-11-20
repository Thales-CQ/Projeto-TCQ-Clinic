import { useAuth } from "../../hooks/useAuth";
import ProfessionalEditFeature from "./ProfessionalEditFeature";
import ProfessionalListFeature from "./ProfessionalListFeature";
import Professionals from "./components/Professionals";
import ProfessionalForm from "./components/ProfessionalForm";
import useProfessionalForm from "./hooks/useProfessionalForm";
import useProfessionals from "./hooks/useProfessionals";

export default function ProfessionalsFeature({ view = "consultar", onViewChange }) {
  const professionals = useProfessionals({ view, onViewChange });
  const content = professionals.creating ? (
    <ProfessionalCreateFeature
      onSaved={professionals.onSaved}
      onCancel={professionals.onCancel}
      onFailure={professionals.handleFailure}
    />
  ) : professionals.editing ? (
    <ProfessionalEditFeature
      professionalId={professionals.editingId}
      canChangeStatus={professionals.canChangeStatus}
      onSaved={professionals.onSaved}
      onCancel={professionals.onCancel}
      onFailure={professionals.handleFailure}
    />
  ) : (
    <ProfessionalListFeature
      professionals={professionals.professionalPage.professionals}
      loading={professionals.loading}
      error={professionals.error}
      page={professionals.page}
      total={professionals.professionalPage.total}
      perPage={professionals.perPage}
      search={professionals.search}
      onSearchChange={professionals.handleSearchChange}
      onPageChange={professionals.handlePageChange}
      onEdit={professionals.onEdit}
      onStatusUpdated={professionals.handleStatusUpdated}
      onFailure={professionals.handleFailure}
      canEdit={professionals.canEdit}
      canChangeStatus={professionals.canChangeStatus}
    />
  );

  return <Professionals creating={professionals.creating} editing={professionals.editing}>
    {content}
  </Professionals>;
}

function ProfessionalCreateFeature(props) {
  const { hasPermission } = useAuth();
  const form = useProfessionalForm({
    ...props,
    canVerify: hasPermission("registrations.verify"),
  });
  return <ProfessionalForm form={form} onCancel={props.onCancel} />;
}
