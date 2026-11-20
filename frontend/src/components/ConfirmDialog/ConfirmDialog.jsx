import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import Button from "../Button/Button";
import {
  getConfirmationSnapshot,
  settleConfirmation,
  subscribeConfirmation,
} from "./confirmationState.js";
import "./ConfirmDialog.css";

const FOCUSABLE = 'button:not([disabled]), a[href]';

export default function ConfirmDialog() {
  const confirmation = useSyncExternalStore(
    subscribeConfirmation,
    getConfirmationSnapshot,
    () => null,
  );
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!confirmation) return undefined;

    const previouslyFocused = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        settleConfirmation(false);
        return;
      }
      if (event.key !== "Tab") return;
      const focusables = Array.from(dialogRef.current?.querySelectorAll(FOCUSABLE) ?? []);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [confirmation]);

  if (!confirmation) return null;

  const {
    title, description, confirmLabel, cancelLabel, tone,
  } = confirmation;

  return (
    <div className="confirm-dialog__backdrop" onClick={() => settleConfirmation(false)}>
      <div
        ref={dialogRef}
        className="confirm-dialog"
        data-tone={tone}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="confirm-dialog__body">
          <h2 id={titleId} className="confirm-dialog__title">{title}</h2>
          <p id={descriptionId} className="confirm-dialog__description">{description}</p>
        </div>
        <div className="confirm-dialog__actions">
          <Button variant="secondary" className="confirm-dialog__cancel" onClick={() => settleConfirmation(false)}>
            {cancelLabel}
          </Button>
          <Button ref={confirmRef} className="confirm-dialog__confirm" onClick={() => settleConfirmation(true)}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
