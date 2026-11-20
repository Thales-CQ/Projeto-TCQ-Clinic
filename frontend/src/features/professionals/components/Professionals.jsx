import "../styles/Professionals.css";

export default function Professionals({ creating, editing, children }) {
  const formView = creating || editing;
  return (
    <section className="module-shell professionals" aria-labelledby="professionals-title">
      <div className={`professionals__content${formView ? " professionals__content--form" : ""}`}>
        {formView && (
          <header className="professionals__header">
            <h2 id="professionals-title">{editing ? "Editar profissional" : "Novo profissional"}</h2>
          </header>
        )}
        {children}
      </div>
    </section>
  );
}
