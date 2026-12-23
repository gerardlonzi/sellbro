import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";

const CLE_DUREE_AUDIO = "config_duree_audio_cache";
const DEFAUT_DUREE_AUDIO = 20;

/** Durée maximale d'un enregistrement vocal (secondes) — modifiable dans app_config.duree_max_vocal_secondes. */
export async function chargerDureeMaxAudio(): Promise<number> {
  try {
    const { data } = await Promise.race([
      supabase.from("app_config").select("valeur").eq("cle", "duree_max_vocal_secondes").maybeSingle(),
      new Promise<never>((_, rejet) => setTimeout(() => rejet(new Error("timeout")), 4000)),
    ]);
    const n = parseInt(String((data as any)?.valeur ?? ""), 10);
    if (Number.isFinite(n) && n >= 5 && n <= 120) {
      await AsyncStorage.setItem(CLE_DUREE_AUDIO, String(n));
      return n;
    }
  } catch {}
  try {
    const cache = parseInt((await AsyncStorage.getItem(CLE_DUREE_AUDIO)) ?? "", 10);
    if (Number.isFinite(cache) && cache >= 5) return cache;
  } catch {}
  return DEFAUT_DUREE_AUDIO;
}

export async function lireDureeMaxAudioEnCache(): Promise<number> {
  try {
    const cache = parseInt((await AsyncStorage.getItem(CLE_DUREE_AUDIO)) ?? "", 10);
    if (Number.isFinite(cache) && cache >= 5) return cache;
  } catch {}
  return DEFAUT_DUREE_AUDIO;
}