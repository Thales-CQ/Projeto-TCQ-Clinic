import { useSyncExternalStore } from "react";
import { guardedSetHash } from "../components/ConfirmDialog/unsavedGuard.js";
import { findDestination, resolveDestination } from "../routes/navigation";

function subscribe(onChange) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getSnapshot() {
  return resolveDestination(window.location.hash);
}

async function navigate(destinationId) {
  const destination = findDestination(destinationId);
  if (destination) await guardedSetHash(destination.href);
}

export function useNavigation() {
  const destination = useSyncExternalStore(subscribe, getSnapshot);
  return { destination, activeModuleId: destination.moduleId, navigate };
}
