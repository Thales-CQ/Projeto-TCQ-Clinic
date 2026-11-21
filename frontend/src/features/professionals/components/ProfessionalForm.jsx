import Button from "../../../components/Button/Button";
import FormField from "../../../components/FormField/FormField";
import SelectField from "../../../components/SelectField/SelectField";
import TextField from "../../../components/TextField/TextField";
import useUnsavedChanges from "../../../hooks/useUnsavedChanges";
import { userOptionLabel } from "../state/professionalForm";
import QualificationRow from "./QualificationRow";
import "../styles/ProfessionalForm.css";

export default function ProfessionalForm({ form, onCancel, extraActions }) {
  const {
    addQualification, bodies, canVerify, catalogsError, catalogsLoading,
    editing, emailInput, error, errorMessage, fieldErrors, fullNameInput, handleSubmit,
    phoneInput, professionChangeWarning, professions, professionInput, qualificationsInput,
    registrationInput,
    registrationMaxLength, registrationRequired, saving, setCatalogsRetry, setField,
    setUsersRetry, specialtyOptions, userInput, users, usersError, usersLoading, values,
  } = form;
  const { markUnsaved, confirmDiscard } = useUnsavedChanges();
  const createBlocked = !editing && (usersLoading || Boolean(usersError)
    || catalogsLoading || Boolean(catalogsError) || !values.profession_id);

  function handleCancel() {
    void confirmDiscard(onCancel);
  }

  return (
    <form className="professional-form" aria-labelledby="professionals-title" aria-busy={saving}
      onSubmit={handleSubmit} onChange={markUnsaved} noValidate>
      {error && <p ref={errorMessage} className="professional-form__error" role="alert" tabIndex={-1}>{error}</p>}

      <div className="professional-form__fields">
        <FormField className="professional-form__field" label="Profissão" htmlFor="professional-profession"
          error={fieldErrors.profession_id} errorId="professional-profession-error">
          <SelectField ref={professionInput} id="professional-profession" name="profession_id"
            value={values.profession_id} onChange={(event) => setField("profession_id", event.target.value)}
            disabled={saving || catalogsLoading}
            aria-invalid={Boolean(fieldErrors.profession_id)}
            aria-describedby={fieldErrors.profession_id ? "professional-profession-error" : undefined}
            required>
            <option value="">Selecione a profissão</option>
            {professions.map((profession) => (
              <option key={profession.id} value={profession.id}>{profession.name}</option>
            ))}
          </SelectField>
          {catalogsLoading && <p className="professionals__hint" role="status">Carregando profissões...</p>}
          {catalogsError && <p className="professional-form__user-error" role="alert">
            Não foi possível carregar profissões e especialidades.
            <Button variant="secondary" onClick={() => setCatalogsRetry((current) => current + 1)}>
              Tentar novamente
            </Button>
          </p>}
        </FormField>

        {editing && values.registration_number && (
          <FormField className="professional-form__field" label="Registro legado" htmlFor="professional-registration"
            error={fieldErrors.registration_number} errorId="professional-registration-error">
            <TextField ref={registrationInput} id="professional-registration" name="registration_number"
              value={values.registration_number} maxLength={registrationMaxLength}
              onChange={(event) => setField("registration_number", event.target.value)}
              aria-invalid={Boolean(fieldErrors.registration_number)}
              aria-describedby={fieldErrors.registration_number ? "professional-registration-error" : undefined}
              autoComplete="off" disabled={saving} />
            <span className="professional-form__hint">
              Registro histórico do cadastro. Informe o número atual em uma qualificação.
            </span>
          </FormField>
        )}

        <FormField className="professional-form__field" label="Nome completo" htmlFor="professional-name"
          error={fieldErrors.full_name} errorId="professional-name-error">
          <TextField ref={fullNameInput} id="professional-name" name="full_name"
            value={values.full_name} onChange={(event) => setField("full_name", event.target.value)}
            aria-invalid={Boolean(fieldErrors.full_name)}
            aria-describedby={fieldErrors.full_name ? "professional-name-error" : undefined}
            autoComplete="name" disabled={saving} required />
        </FormField>

        <FormField className="professional-form__field" label="Telefone" htmlFor="professional-phone"
          error={fieldErrors.phone} errorId="professional-phone-error">
          <TextField ref={phoneInput} id="professional-phone" name="phone" type="tel"
            value={values.phone} onChange={(event) => setField("phone", event.target.value)}
            aria-invalid={Boolean(fieldErrors.phone)}
            aria-describedby={fieldErrors.phone ? "professional-phone-error" : undefined}
            placeholder="(11) 98888-7777" autoComplete="tel" disabled={saving} />
        </FormField>

        <FormField className="professional-form__field" label="E-mail" htmlFor="professional-email"
          error={fieldErrors.email} errorId="professional-email-error">
          <TextField ref={emailInput} id="professional-email" name="email" type="email"
            value={values.email} onChange={(event) => setField("email", event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "professional-email-error" : undefined}
            placeholder="nome@exemplo.com" autoComplete="email" disabled={saving} />
        </FormField>

        <FormField className="professional-form__field professional-form__field--wide" label="Vínculo com usuário"
          htmlFor="professional-user" error={fieldErrors.user_id} errorId="professional-user-error">
          <SelectField ref={userInput} id="professional-user" name="user_id" value={values.user_id}
            onChange={(event) => setField("user_id", event.target.value)}
            disabled={saving || createBlocked}
            aria-invalid={Boolean(fieldErrors.user_id)}
            aria-describedby={fieldErrors.user_id ? "professional-user-error" : undefined}>
            <option value="">Sem vínculo</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>{userOptionLabel(user)}</option>
            ))}
          </SelectField>
          {usersLoading && <p className="professionals__hint" role="status">Carregando usuários disponíveis...</p>}
          {usersError && <p className="professional-form__user-error" role="alert">
            Não foi possível carregar os usuários disponíveis.
            <Button variant="secondary" onClick={() => setUsersRetry((current) => current + 1)}>
              Tentar novamente
            </Button>
          </p>}
        </FormField>
      </div>

      {professionChangeWarning && (
        <p className="professional-form__warning" role="status">{professionChangeWarning}</p>
      )}

      <section className="professional-form__qualifications" ref={qualificationsInput} tabIndex={-1}
        aria-labelledby="professional-qualifications-title"
        aria-describedby={fieldErrors.qualifications ? "professional-qualifications-error" : undefined}>
        <header className="professional-form__qualifications-header">
          <div>
            <h3 id="professional-qualifications-title">Qualificações e registros</h3>
            <p className="professional-form__hint">
              Cada especialidade possui seu próprio conselho e número de registro.
              {registrationRequired
                ? " Esta profissão exige pelo menos um número de registro."
                : " O registro é opcional nesta profissão."}
            </p>
          </div>
          <Button variant="secondary" disabled={saving || catalogsLoading || !values.profession_id}
            onClick={addQualification}>
            Adicionar especialidade
          </Button>
        </header>

        {fieldErrors.qualifications && (
          <p className="professional-form__error" role="alert" id="professional-qualifications-error">
            {fieldErrors.qualifications}
          </p>
        )}

        {values.qualifications.length === 0 ? (
          <p className="professional-form__empty" role="status">
            Nenhuma qualificação informada.
          </p>
        ) : (
          <div className="professional-form__qualification-list">
            {values.qualifications.map((row, index) => (
              <QualificationRow key={row.key} row={row} index={index} form={form}
                specialties={specialtyOptions} bodies={bodies}
                registrationRequired={registrationRequired} canVerify={canVerify} />
            ))}
          </div>
        )}
      </section>

      {editing && form.canChangeStatus && (
        <div className="professional-form__fields">
          <FormField className="professional-form__field professional-form__field--checkbox"
            label="Status" htmlFor="professional-active" labelClassName="professional-form__status-label">
            <label className="professional-form__checkbox" htmlFor="professional-active">
              <input id="professional-active" name="is_active" type="checkbox"
                checked={values.is_active}
                onChange={(event) => setField("is_active", event.target.checked)}
                disabled={saving} />
              Ativo
            </label>
          </FormField>
        </div>
      )}

      <div className="professional-form__actions">
        {extraActions}
        <Button variant="secondary" onClick={handleCancel} disabled={saving}>Cancelar</Button>
        <Button type="submit" disabled={saving || createBlocked}>
          {saving ? "Salvando..." : editing ? "Salvar alterações" : "Cadastrar profissional"}
        </Button>
      </div>
    </form>
  );
}
