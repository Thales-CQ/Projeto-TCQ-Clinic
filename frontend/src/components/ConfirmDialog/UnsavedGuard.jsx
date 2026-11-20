import { useEffect } from "react";
import { attachUnsavedGuard } from "./unsavedGuard.js";

export default function UnsavedGuard() {
  useEffect(() => attachUnsavedGuard(), []);
  return null;
}
