import Button from "../../../components/Button/Button";
import FormField from "../../../components/FormField/FormField";
import SelectField from "../../../components/SelectField/SelectField";
import TextField from "../../../components/TextField/TextField";
import useUnsavedChanges from "../../../hooks/useUnsavedChanges";
import { userOptionLabel } from "../state/professionalForm";
import "../styles/ProfessionalForm.css";

export default function ProfessionalForm({ form, onCancel, extraActions }) {
  const {
    editing, emailInput, error, errorMessage, fieldErrors, fullNameInput, handleSubmit,
    phoneInput, registrationInput, registrationMaxLength, saving, setField,
    setUsersRetry, userInput, users, usersError, usersLoading, values,
  } = form;
  const { markUnsaved, confirmDiscard } = useUnsavedChanges();
  const createBlocked = !editing && (usersLoading || Boolean(usersError));

  function handleCancel() {
    void confirmDiscard(onCancel);
  }

  return (
    <form className="professional-form" aria-labelledby="professionals-title" aria-busy={saving}
      onSubmit={handleSubmit} onChange={markUnsaved} noValidate>
      {error && <p ref={errorMessage} className="professional-form__error" role="alert" tabIndex={-1}>{error}</p>}

      <div className="professional-form__fields">
        <FormField className="professional-form__field" label="Registro profissional" htmlFor="professional-registration"
          error={fieldErrors.registration_number} errorId="professional-registration-error">
          <TextField ref={registrationInput} id="professional-registration" name="registration_number"
            value={values.registration_number} maxLength={registrationMaxLength}
            onChange={(event) => setField("registration_number", event.target.value)}
            aria-invalid={Boolean(fieldErrors.registration_number)}
            aria-describedby={fieldErrors.registration_number ? "professional-registration-error" : undefined}
            placeholder="CRM/SP 12345" autoComplete="off" disabled={saving} required />
        </FormField>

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

        {editing && form.canChangeStatus && (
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
        )}
      </div>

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
