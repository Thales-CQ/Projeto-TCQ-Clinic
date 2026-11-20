import { useAuth } from "../../hooks/useAuth";
import ProfessionalForm from "./components/ProfessionalForm";
import useProfessionalEdit from "./hooks/useProfessionalEdit";
import useProfessionalForm from "./hooks/useProfessionalForm";

export default function ProfessionalEditFeature({ professionalId, onSaved, onCancel, onFailure, canChangeStatus }) {
  const edit = useProfessionalEdit({ professionalId, onFailure });
  let form = null;
  if (!edit.loading && !edit.loadError && edit.professional) {
    form = <ProfessionalFormFeature
      professional={edit.professional}
      canChangeStatus={canChangeStatus}
      onSaved={onSaved}
      onCancel={onCancel}
      onFailure={onFailure}
    />;
  }
  return <>
    {edit.loadError && <p className="professionals__error" role="alert">{edit.loadError}</p>}
    {edit.loading && <p className="professionals__hint" role="status">Carregando profissional...</p>}
    {form}
  </>;
}

function ProfessionalFormFeature(props) {
  const { hasPermission } = useAuth();
  const form = useProfessionalForm({
    ...props,
    canVerify: hasPermission("registrations.verify"),
  });
  return <ProfessionalForm form={form} onCancel={props.onCancel} />;
}
