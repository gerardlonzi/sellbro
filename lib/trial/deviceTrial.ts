import * as Application from "expo-application";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";
import { obtenirUserId } from "@/lib/auth/userCache";
import { avecTimeout } from "@/lib/timeout";

const CLE_ESSAI = "essai_gratuit_cache";

export async function obtenirIdentifiantAppareil(): Promise<string> {
  if (Platform.OS === "android") {
    return Application.getAndroidId() ?? "inconnu-android";
  }
  const id = await Application.getIosIdForVendorAsync();
  return id ?? "inconnu-ios";
}

export type EtatEssai = { actif: boolean; joursRestants: number; dateFin: string | null; connu: boolean };

type CacheEssai = EtatEssai & { userId?: string | null };

async function lireCache(): Promise<EtatEssai | null> {
  try {
    const brut = await AsyncStorage.getItem(CLE_ESSAI);
    if (!brut) return null;
    const cache = JSON.parse(brut) as CacheEssai;

    const userId = await obtenirUserId();
    if (!userId || cache.userId !== userId) return null;

    return { ...cache, connu: true };
  } catch {
    return null;
  }
}

async function ecrireCache(etat: EtatEssai) {
  try {
    const userId = await obtenirUserId();
    await AsyncStorage.setItem(CLE_ESSAI, JSON.stringify({ ...etat, userId }));
  } catch {}
}

export async function estEssaiActifLocal(): Promise<boolean> {
  const cache = await lireCache();

  if (!cache || !cache.dateFin) return false;
  return new Date(cache.dateFin).getTime() > Date.now();
}

export async function obtenirEtatEssaiLocal(): Promise<EtatEssai> {
  const cache = await lireCache();
  if (cache?.dateFin) {
    const fin = new Date(cache.dateFin).getTime();
    const joursRestants = Math.ceil((fin - Date.now()) / 86400000);
    return {
      actif: joursRestants > 0,
      joursRestants: Math.max(0, joursRestants),
      dateFin: cache.dateFin,
      connu: true,
    };
  }

  return { actif: false, joursRestants: 0, dateFin: null, connu: false };
}

export async function effacerCacheEssai(): Promise<void> {
  try {
    await AsyncStorage.removeItem(CLE_ESSAI);
  } catch {}
}

export async function simulerEssaiExpire(): Promise<void> {
  await ecrireCache({
    actif: false,
    joursRestants: 0,
    dateFin: new Date(Date.now() - 86400000).toISOString(),
    connu: true,
  });
}

export async function simulerEssaiActif(): Promise<void> {
  await ecrireCache({
    actif: true,
    joursRestants: 3,
    dateFin: new Date(Date.now() + 3 * 86400000).toISOString(),
    connu: true,
  });
}

export async function demarrerOuVerifierEssaiGratuit(): Promise<EtatEssai> {

  const userId = await obtenirUserId();
  if (userId) {
    try {

      const { data, error } = await avecTimeout(supabase.rpc("demarrer_essai_user", { p_user_id: userId }), 6000);
      if (!error && Array.isArray(data) && data.length > 0) {
        const r = data[0];
        const etat: EtatEssai = {
          actif: r.jours_restants > 0,
          joursRestants: r.jours_restants,
          dateFin: r.date_fin,
          connu: true,
        };
        await ecrireCache(etat);
        return etat;
      }
    } catch {
    }
  }

  const cache = await lireCache();
  if (cache) {
    const actif = cache.dateFin ? new Date(cache.dateFin).getTime() > Date.now() : false;
    return { ...cache, actif };
  }

  return { actif: false, joursRestants: 0, dateFin: null, connu: false };
}