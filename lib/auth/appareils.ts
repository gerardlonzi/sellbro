import { Platform } from "react-native";
import * as Application from "expo-application";
import { supabase } from "@/lib/supabase/client";
import { obtenirIdentifiantAppareil } from "@/lib/trial/deviceTrial";

export type AppareilLigne = { id: string; device_id: string; nom: string | null; derniere_activite: string };

/** Enregistre cet appareil auprès du forfait (voir supabase/20261221_appareils.sql). En cas d'erreur, on laisse passer : l'application ne doit jamais se bloquer seule. */
export async function verifierAppareilMobile(): Promise<{ ok: boolean; max: number | null }> {
  try {
    const id = await obtenirIdentifiantAppareil();
    const nom = `${Platform.OS === "ios" ? "iPhone" : "Android"} · Cikap ${Application.nativeApplicationVersion ?? ""}`.trim();
    const { data, error } = await supabase.rpc("enregistrer_appareil", { p_device_id: `app-${id}`, p_nom: nom, p_plateforme: Platform.OS });
    if (error || !data) return { ok: true, max: null };
    const d = data as { ok: boolean; max?: number | null };
    return { ok: d.ok, max: d.max ?? null };
  } catch { return { ok: true, max: null }; }
}

export async function listerAppareilsMobile(): Promise<AppareilLigne[]> {
  const { data } = await supabase.from("appareils").select("id,device_id,nom,derniere_activite").order("derniere_activite", { ascending: false });
  return (data as AppareilLigne[]) ?? [];
}
export async function retirerAppareilMobile(id: string) { await supabase.rpc("retirer_appareil", { p_id: id }); }
export const identifiantCetAppareil = async () => `app-${await obtenirIdentifiantAppareil()}`;
