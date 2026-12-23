import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";
import { versionDonnees } from "@/lib/dataVersion";

export function useRechargerSiModifie(charger: () => void, deps: unknown[] = []) {
  const vue = useRef<{ v: number; d: string } | null>(null);
  useFocusEffect(
    useCallback(() => {
      const cle = JSON.stringify(deps);
      if (!vue.current || vue.current.v !== versionDonnees() || vue.current.d !== cle) {
        vue.current = { v: versionDonnees(), d: cle };
        charger();
      }
    }, deps)
  );
}
