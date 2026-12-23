import { useEffect } from "react";
import { useConnexion } from "@/lib/useConnexion";
import { synchroniserSiNecessaire } from "@/lib/database/sync";

export function useSynchronisation() {
  const enLigne = useConnexion();

  useEffect(() => {
    if (enLigne) synchroniserSiNecessaire();
  }, [enLigne]);
}
