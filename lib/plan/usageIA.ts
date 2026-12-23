import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";
import { obtenirUserId } from "@/lib/auth/userCache";
import { avecTimeout } from "@/lib/timeout";

export type UsageIA = {
  quotaScan: number;
  quotaVocal: number;
  scansUtilises: number;
  vocauxUtilises: number;
};

const CLE = "usage_ia_v1";

let usage: UsageIA | null = null;
const abonnes = new Set<(u: UsageIA | null) => void>();

function publier(u: UsageIA | null) {
  usage = u;
  abonnes.forEach((cb) => cb(u));
}

export function usageIAActuel(): UsageIA | null {
  return usage;
}

export async function rafraichirUsageIA(): Promise<void> {
  try {
    const userId = await obtenirUserId();
    if (!userId) return;
    if (!usage) {
      const brut = await AsyncStorage.getItem(`${CLE}_${userId}`);
      if (brut) publier(JSON.parse(brut));
    }
    const { data, error } = await avecTimeout(supabase.rpc("mon_usage_ia"), 6000);
    if (error || !data) return;
    const u: UsageIA = {
      quotaScan: data.quota_scan ?? 0,
      quotaVocal: data.quota_vocal ?? 0,
      scansUtilises: data.scans_utilises ?? 0,
      vocauxUtilises: data.vocaux_utilises ?? 0,
    };
    publier(u);
    AsyncStorage.setItem(`${CLE}_${userId}`, JSON.stringify(u)).catch(() => {});
  } catch {}
}

export function compterUsageIA(type: "scan" | "vocal") {
  if (!usage) return;
  publier(
    type === "scan"
      ? { ...usage, scansUtilises: usage.scansUtilises + 1 }
      : { ...usage, vocauxUtilises: usage.vocauxUtilises + 1 }
  );
  rafraichirUsageIA();
}

export function quotaIAAtteint(type: "scan" | "vocal"): boolean {
  if (!usage) return false;
  return type === "scan"
    ? usage.quotaScan > 0 && usage.scansUtilises >= usage.quotaScan
    : usage.quotaVocal > 0 && usage.vocauxUtilises >= usage.quotaVocal;
}

export function useUsageIA(): UsageIA | null {
  const [etat, setEtat] = useState<UsageIA | null>(usage);
  useEffect(() => {
    abonnes.add(setEtat);
    rafraichirUsageIA();
    return () => {
      abonnes.delete(setEtat);
    };
  }, []);
  return etat;
}
