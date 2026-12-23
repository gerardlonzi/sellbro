import AsyncStorage from "@react-native-async-storage/async-storage";
import { Q } from "@nozbe/watermelondb";
import { database } from "@/lib/database";
import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";

const CLE = "retention_cache_v1";
const CLE_DERNIERE = "purge_locale_derniere";

type Retention = { mouvements: number; activite: number };

async function lireRetention(): Promise<Retention> {
  try {
    const { data } = await avecTimeout(supabase.from("app_config").select("cle, valeur").in("cle", ["retention_mouvements_jours", "retention_activite_jours"]), 5000);
    if (data && data.length) {
      const r = { mouvements: 0, activite: 0 };
      for (const l of data as any[]) {
        const n = parseInt(l.valeur, 10) || 0;
        if (l.cle === "retention_mouvements_jours") r.mouvements = n; else r.activite = n;
      }
      await AsyncStorage.setItem(CLE, JSON.stringify(r));
      return r;
    }
  } catch {}
  try { const brut = await AsyncStorage.getItem(CLE); if (brut) return JSON.parse(brut); } catch {}
  return { mouvements: 0, activite: 0 };
}

/** Allège la base du téléphone selon les durées définies dans app_config (une fois par jour). Les lignes déjà
 *  synchronisées sont supprimées localement seulement (jamais une suppression envoyée au serveur). */
export async function purgerHistoriqueLocal(): Promise<void> {
  try {
    const aujourdhui = new Date().toISOString().slice(0, 10);
    if ((await AsyncStorage.getItem(CLE_DERNIERE)) === aujourdhui) return;
    const r = await lireRetention();
    const jour = 86400000;
    await database.write(async () => {
      for (const [table, jours] of [["mouvements_stock", r.mouvements], ["journal_activite", r.activite]] as const) {
        if (jours <= 0) continue;
        const vieux = await database.get(table).query(Q.where("cree_le", Q.lt(Date.now() - jours * jour)), Q.where("synchronise", true)).fetch();
        for (const l of vieux) await (l as any).destroyPermanently();
      }
    });
    await AsyncStorage.setItem(CLE_DERNIERE, aujourdhui);
  } catch {}
}
