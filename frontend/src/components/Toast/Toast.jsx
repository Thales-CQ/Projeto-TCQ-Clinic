import { useSyncExternalStore } from "react";
import {
  dismissToast,
  getToastSnapshot,
  pauseToast,
  resumeToast,
  subscribeToast,
} from "./toastState.js";
import "./Toast.css";

export default function Toast() {
  const toast = useSyncExternalStore(subscribeToast, getToastSnapshot, getToastSnapshot);

  if (!toast) return null;

  const isError = toast.tone === "error";

  return (
    <div className="toast-layer">
      <div
        key={toast.id}
        className="toast"
        data-tone={toast.tone}
        data-paused={toast.paused ? "true" : "false"}
        role={isError ? "alert" : "status"}
        aria-live={isError ? "assertive" : "polite"}
        aria-atomic="true"
        onMouseEnter={pauseToast}
        onMouseLeave={(event) => {
          if (!event.currentTarget.contains(document.activeElement)) resumeToast();
        }}
        onFocusCapture={pauseToast}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) resumeToast();
        }}
      >
        <span className="toast__icon" aria-hidden="true">
          {isError ? (
            <svg viewBox="0 0 24 24" focusable="false">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4.5M12 16h.01" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" focusable="false">
              <circle cx="12" cy="12" r="9" />
              <path d="m8.3 12.2 2.4 2.4 5-5.2" />
            </svg>
          )}
        </span>
        <div className="toast__copy">
          <strong className="toast__title">{isError ? "Erro" : "Sucesso"}</strong>
          <p className="toast__message">{toast.message}</p>
        </div>
        <button className="toast__close" type="button" aria-label="Fechar aviso" onClick={dismissToast}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
        <span className="toast__duration" aria-hidden="true" />
      </div>
    </div>
  );
}
