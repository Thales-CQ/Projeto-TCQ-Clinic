import ThemePicker from "../../components/ThemePicker/ThemePicker.jsx";
import { useTheme } from "../../hooks/useTheme";
import "./Appearance.css";

export default function Appearance() {
  const { theme, setTheme, themeValues, themeUpdating, skin, visualThemes } = useTheme();
  const currentTemplate = visualThemes.find((option) => option.id === skin);
  const modes = [
    { id: themeValues.LIGHT, label: "Claro" },
    { id: themeValues.DARK, label: "Escuro" },
  ];

  return (
    <section className="appearance" aria-labelledby="appearance-title">
      <header className="appearance__intro">
        <h1 id="appearance-title">Aparência</h1>
        <p>Escolha o visual do sistema. A alteração é imediata: o template fica neste navegador e o modo de cor fica salvo na sua conta.</p>
      </header>

      <ThemePicker />

      <section className="appearance__mode" aria-labelledby="appearance-mode-title">
        <div className="appearance__mode-heading">
          <h2 id="appearance-mode-title">Modo de cor</h2>
          <p>Quando você está logado, o modo escolhido acompanha sua conta.</p>
        </div>
        <div className="appearance__mode-options" role="group" aria-label="Modo de cor">
          {modes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className="appearance__mode-option"
              data-mode={mode.id}
              aria-pressed={theme === mode.id}
              disabled={themeUpdating}
              onClick={() => setTheme(mode.id)}
            >
              <span className="appearance__mode-dot" aria-hidden="true" />
              {mode.label}
            </button>
          ))}
        </div>
      </section>

      <p className="appearance__note">
        Template atual: <strong>{currentTemplate?.label ?? "Clássico"}</strong>. O template fica salvo
        neste navegador; o modo de cor continua disponível também no cabeçalho.
      </p>
    </section>
  );
}
