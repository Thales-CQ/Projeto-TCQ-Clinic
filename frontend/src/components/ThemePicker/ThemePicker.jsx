import { useId } from "react";
import { useTheme } from "../../hooks/useTheme";
import "./ThemePicker.css";

export default function ThemePicker() {
  const { skin, setSkin, visualThemes } = useTheme();
  const groupId = useId();

  return (
    <fieldset className="theme-picker">
      <legend className="theme-picker__legend">Template visual</legend>
      <div className="theme-picker__options">
        {visualThemes.map((option) => {
          const selected = skin === option.id;
          const previewStyle = {
            "--preview-light": option.swatch.light,
            "--preview-light-accent": option.swatch.lightAccent,
            "--preview-dark": option.swatch.dark,
            "--preview-dark-accent": option.swatch.darkAccent,
          };

          return (
            <label
              key={option.id}
              className={`theme-picker__option${selected ? " theme-picker__option--selected" : ""}`}
            >
              <input
                className="theme-picker__input"
                type="radio"
                name={`${groupId}-skin`}
                value={option.id}
                checked={selected}
                onChange={() => setSkin(option.id)}
              />
              <span
                className={`theme-picker__preview theme-picker__preview--${option.id}`}
                style={previewStyle}
                aria-hidden="true"
              >
                <span className="theme-picker__preview-mode theme-picker__preview-mode--light">
                  <span className="theme-picker__preview-lines" />
                </span>
                <span className="theme-picker__preview-mode theme-picker__preview-mode--dark">
                  <span className="theme-picker__preview-lines" />
                </span>
              </span>
              <span className="theme-picker__copy">
                <strong>{option.label}</strong>
                <small>{option.hint}</small>
                {selected && <span className="theme-picker__status">Em uso</span>}
              </span>
              {selected && (
                <svg className="theme-picker__check" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="m5 12.5 4.5 4.5L19 7" />
                </svg>
              )}
            </label>
          );
        })}
      </div>
      <p className="theme-picker__hint">
        A escolha fica neste navegador e não altera seus dados nem permissões.
      </p>
    </fieldset>
  );
}
