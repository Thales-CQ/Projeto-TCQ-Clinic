import ProfessionalList from "./components/ProfessionalList";
import ProfessionalTable from "./components/ProfessionalTable";
import useProfessionalListStatus from "./hooks/useProfessionalListStatus";

export default function ProfessionalListFeature({
  onEdit, onStatusUpdated, onFailure, canEdit, canChangeStatus, ...list
}) {
  const status = useProfessionalListStatus({ onStatusUpdated, canChangeStatus, onFailure });
  const tableContent = list.professionals.length > 0 ? (
    <ProfessionalTable professionals={list.professionals} onEdit={onEdit}
      canEdit={canEdit} status={status} />
  ) : null;

  return <ProfessionalList {...list} status={status} tableContent={tableContent} />;
}
