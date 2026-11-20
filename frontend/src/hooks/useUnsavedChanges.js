import { useSyncExternalStore } from "react";
import {
  clearUnsaved,
  confirmDiscard,
  getUnsavedSnapshot,
  markUnsaved,
  subscribeUnsaved,
} from "../components/ConfirmDialog/unsavedGuard.js";

// Forms call markUnsaved() on change and clearUnsaved() after a successful save
// or an explicit cancel. The global guard owns the navigation listeners.
export default function useUnsavedChanges() {
  const dirty = useSyncExternalStore(subscribeUnsaved, getUnsavedSnapshot, () => false);
  return { dirty, markUnsaved, clearUnsaved, confirmDiscard };
}
