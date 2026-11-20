import { useState } from "react";
import Button from "../../../components/Button/Button";
import SelectField from "../../../components/SelectField/SelectField";
import TextField from "../../../components/TextField/TextField";
import { qualificationLabel } from "../state/professionalForm";
import "../styles/QualificationRow.css";

const STATUS_LABELS = {
  not_required: "Registro não exigido",
  not_informed: "Registro não informado",
  pending: "Aguardando conferência",
  format_ok: "Formato verificado — sem conferência externa",
  manually_verified: "Conferido manualmente",
  divergent: "Divergência registrada",
  inactive: "Registro inativo no conselho",
};

const VERIFICATION_OPTIONS = [
  ["manually_verified", "Conferido manualmente"],
  ["divergent", "Divergência registrada"],
  ["inactive", "Registro inativo"],
  ["pending", "Aguardando conferência"],
];

function statusTone(status) {
  if (status === "manually_verified") return "positive";
  if (status === "divergent" || status === "inactive") return "negative";
  return "pending";
}

export default function QualificationRow({
  row, index, form, specialties, bodies, registrationRequired,
}) {
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("manually_verified");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [localError, setLocalError] = useState("");
  const {
    canVerify, fieldErrors, registrationMaxLength, saving, setQualificationField,
    setVerificationErrors, verificationErrors, verifyingIndex, removeQualification,
  } = form;
  const errors = verificationErrors[index] ?? {};
  const nameFor = (field) => `qualifications.${index}.${field}`;
  const errorFor = (field) => fieldErrors[nameFor(field)];
  const status = row.verification_status || "not_informed";
  const canConfirm = canVerify && Boolean(row.id);

  function handleVerifyClick() {
    setLocalError("");
    setEvidenceNote(row.evidence_note ?? "");
    setVerificationErrors((current) => ({ ...current, [index]: {} }));
    setVerificationOpen((current) => !current);
  }

  async function handleVerifySubmit(event) {
    event.preventDefault();
    setLocalError("");
    if (verificationStatus === "manually_verified" && !evidenceNote.trim()) {
      setLocalError("Descreva a evidência da conferência manual.");
      return;
    }
    const confirmed = await form.handleVerification(index, {
      verification_status: verificationStatus,
      evidence_note: evidenceNote.trim(),
    });
    if (confirmed) setVerificationOpen(false);
  }

  return (
    <section className="qualification-row" aria-labelledby={`qualification-${row.key}-title`}>
      <header className="qualification-row__header">
        <h3 className="qualification-row__title" id={`qualification-${row.key}-title`}>
          {row.id ? qualificationLabel(row) : `Nova qualificação ${index + 1}`}
        </h3>
        <Button variant="secondary" disabled={saving} onClick={() => removeQualification(index)}>
          Remover
        </Button>
      </header>

      <div className="qualification-row__fields">
        <label className="qualification-row__field qualification-row__field--wide">
          <span>Especialidade</span>
          <SelectField name={nameFor("specialty_id")} value={row.specialty_id}
            onChange={(event) => setQualificationField(index, "specialty_id", event.target.value)}
            disabled={saving}
            aria-invalid={Boolean(errorFor("specialty_id"))}
            aria-describedby={errorFor("specialty_id") ? `${nameFor("specialty_id")}-error` : undefined}>
            <option value="">Selecione a especialidade</option>
            {specialties.map((specialty) => (
              <option key={specialty.id} value={specialty.id} disabled={specialty.inactive}>
                {specialty.name}{specialty.inactive ? " (inativa)" : ""}
              </option>
            ))}
          </SelectField>
          {errorFor("specialty_id") && (
            <span className="qualification-row__error" role="alert" id={`${nameFor("specialty_id")}-error`}>
              {errorFor("specialty_id")}
            </span>
          )}
        </label>

        <label className="qualification-row__field">
          <span>Conselho</span>
          <SelectField name={nameFor("registration_body_id")} value={row.registration_body_id}
            onChange={(event) => setQualificationField(index, "registration_body_id", event.target.value)}
            disabled={saving}
            aria-invalid={Boolean(errorFor("registration_body_id"))}
            aria-describedby={errorFor("registration_body_id") ? `${nameFor("registration_body_id")}-error` : undefined}>
            <option value="">Sem conselho</option>
            {bodies.map((body) => (
              <option key={body.id} value={body.id}>
                {body.code}{body.uf ? ` / ${body.uf}` : ""}
              </option>
            ))}
          </SelectField>
          {errorFor("registration_body_id") && (
            <span className="qualification-row__error" role="alert" id={`${nameFor("registration_body_id")}-error`}>
              {errorFor("registration_body_id")}
            </span>
          )}
        </label>

        <label className="qualification-row__field">
          <span>Número do registro</span>
          <TextField name={nameFor("registration_number")} value={row.registration_number}
            maxLength={registrationMaxLength} onChange={(event) => setQualificationField(
              index, "registration_number", event.target.value,
            )}
            disabled={saving} placeholder="12345" autoComplete="off"
            aria-invalid={Boolean(errorFor("registration_number"))}
            aria-describedby={errorFor("registration_number") ? `${nameFor("registration_number")}-error` : undefined} />
          {errorFor("registration_number") && (
            <span className="qualification-row__error" role="alert" id={`${nameFor("registration_number")}-error`}>
              {errorFor("registration_number")}
            </span>
          )}
        </label>

        <label className="qualification-row__field">
          <span>UF</span>
          <TextField name={nameFor("uf")} value={row.uf} maxLength={2}
            onChange={(event) => setQualificationField(index, "uf", event.target.value)}
            disabled={saving} placeholder="SP"
            aria-invalid={Boolean(errorFor("uf"))}
            aria-describedby={errorFor("uf") ? `${nameFor("uf")}-error` : undefined} />
          {errorFor("uf") && (
            <span className="qualification-row__error" role="alert" id={`${nameFor("uf")}-error`}>
              {errorFor("uf")}
            </span>
          )}
        </label>

        <label className="qualification-row__field">
          <span>Emissão</span>
          <TextField type="date" name={nameFor("issue_date")} value={row.issue_date}
            onChange={(event) => setQualificationField(index, "issue_date", event.target.value)}
            disabled={saving} />
        </label>

        <label className="qualification-row__field">
          <span>Validade</span>
          <TextField type="date" name={nameFor("valid_until")} value={row.valid_until}
            onChange={(event) => setQualificationField(index, "valid_until", event.target.value)}
            disabled={saving} />
        </label>

        <label className="qualification-row__field qualification-row__field--checkbox">
          <input type="checkbox" name={nameFor("is_primary")} checked={row.is_primary}
            onChange={(event) => setQualificationField(index, "is_primary", event.target.checked)}
            disabled={saving} />
          <span>Qualificação principal</span>
        </label>
      </div>

      {registrationRequired && !row.registration_number && (
        <p className="qualification-row__hint" role="status">
          Informe o número de registro para atender à exigência desta profissão.
        </p>
      )}

      <div className="qualification-row__verification">
        <span className={`qualification-row__status is-${statusTone(status)}`}>
          {STATUS_LABELS[status] ?? "Situação não informada"}
        </span>
        {row.verified_at && <span className="qualification-row__verified-at">
          Conferido em {new Date(row.verified_at).toLocaleDateString("pt-BR")}
        </span>}
        {canConfirm && !verificationOpen && (
          <Button variant="secondary" disabled={saving || verifyingIndex !== null}
            onClick={handleVerifyClick}>
            Conferir registro
          </Button>
        )}
      </div>

      {canConfirm && verificationOpen && (
        <form className="qualification-row__verification-form" onSubmit={handleVerifySubmit}>
          <label className="qualification-row__field">
            <span>Resultado da conferência</span>
            <SelectField value={verificationStatus} disabled={verifyingIndex !== null}
              onChange={(event) => setVerificationStatus(event.target.value)}>
              {VERIFICATION_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </SelectField>
          </label>
          <label className="qualification-row__field qualification-row__field--wide">
            <span>Evidência da conferência</span>
            <textarea value={evidenceNote} rows={3} maxLength={500}
              disabled={verifyingIndex !== null}
              onChange={(event) => setEvidenceNote(event.target.value)}
              placeholder="Ex.: conferido no site do conselho em 20/11/2026." />
            {(localError || errors.evidence_note) && (
              <span className="qualification-row__error" role="alert">
                {localError || errors.evidence_note}
              </span>
            )}
          </label>
          <div className="qualification-row__verification-actions">
            <Button type="button" variant="secondary" disabled={verifyingIndex !== null}
              onClick={handleVerifyClick}>
              Cancelar
            </Button>
            <Button type="submit" disabled={verifyingIndex !== null}>
              {verifyingIndex === index ? "Salvando..." : "Salvar conferência"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
