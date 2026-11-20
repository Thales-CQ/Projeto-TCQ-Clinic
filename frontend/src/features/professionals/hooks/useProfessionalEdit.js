import { useEffect, useRef, useState } from "react";
import { getProfessional } from "../../../services/api";

export default function useProfessionalEdit({ professionalId, onFailure }) {
  const [professional, setProfessional] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const onFailureRef = useRef(onFailure);

  useEffect(() => { onFailureRef.current = onFailure; }, [onFailure]);

  useEffect(() => {
    let active = true;
    getProfessional(professionalId).then(
      (data) => { if (active) setProfessional(data.professional); },
      (failure) => {
        if (!active) return;
        setLoadError(failure.message);
        onFailureRef.current?.(failure);
      },
    ).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [professionalId]);

  return { loadError, loading, professional };
}
