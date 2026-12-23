import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";
import { useLangue } from "@/lib/i18n";

export type Annonce = {
  id: string;
  priorite: number;
  emplacements: string[];
  theme: string;
  titre_fr: string;
  titre_en: string | null;
  message_fr: string | null;
  message_en: string | null;
  icone: string | null;
  decor: string | null;
  couleur_debut: string | null;
  couleur_fin: string | null;
  couleur_texte: string | null;
  image_url: string | null;
  reduction_pct: number | null;
  appliquer_aux_abonnements: boolean;
  plans_concernes: string[] | null;
  bouton_fr: string | null;
  bouton_en: string | null;
  action: "aucune" | "premium" | "url" | "route";
  lien: string | null;
  statuts_cibles: string[] | null;
  fermable: boolean;
  date_debut: string | null;
  date_fin: string | null;
  updated_at: string | null;
};

const CLE_CACHE = "annonces_cache_v1";
const CLE_FERMEES = "annonces_fermees_v1";

let annonces: Annonce[] = [];
let chargees = false;
const ecouteurs = new Set<() => void>();

function actuellesValides(liste: Annonce[]): Annonce[] {
  const maintenant = Date.now();
  return liste
    .filter((a) => (!a.date_debut || new Date(a.date_debut).getTime() <= maintenant) && (!a.date_fin || new Date(a.date_fin).getTime() >= maintenant))
    .sort((x, y) => (y.priorite ?? 0) - (x.priorite ?? 0));
}

function publier(liste: Annonce[]) {
  annonces = actuellesValides(liste);
  chargees = true;
  ecouteurs.forEach((cb) => cb());
}

/** Récupère les annonces actives (cache hors ligne). Appelée au démarrage et au retour sur l'accueil. */
export async function chargerAnnonces(): Promise<void> {
  try {
    const { data, error } = await Promise.race([
      supabase.from("annonces").select("*").order("priorite", { ascending: false }),
      new Promise<never>((_, rejet) => setTimeout(() => rejet(new Error("timeout")), 5000)),
    ]);
    if (error) throw error;
    const liste = (data ?? []) as Annonce[];
    await AsyncStorage.setItem(CLE_CACHE, JSON.stringify(liste)).catch(() => {});
    publier(liste);
    return;
  } catch {}
  try {
    const brut = await AsyncStorage.getItem(CLE_CACHE);
    publier(brut ? (JSON.parse(brut) as Annonce[]) : []);
  } catch {
    publier([]);
  }
}

async function lireFermees(): Promise<string[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(CLE_FERMEES)) ?? "[]");
  } catch {
    return [];
  }
}

const cleFermeture = (a: Annonce) => `${a.id}:${a.updated_at ?? ""}`;

/** Annonces à afficher pour un emplacement, dans la langue de l'utilisateur. */
export function useAnnonces(emplacement: string, planId?: string) {
  const statut = planId;
  const { langue } = useLangue();
  const [, forcer] = useState(0);
  const [fermees, setFermees] = useState<string[]>([]);

  useEffect(() => {
    const cb = () => forcer((n) => n + 1);
    ecouteurs.add(cb);
    if (!chargees) chargerAnnonces();
    lireFermees().then(setFermees);
    return () => {
      ecouteurs.delete(cb);
    };
  }, []);

  const fermer = useCallback(async (a: Annonce) => {
    const nouvelle = [...(await lireFermees()), cleFermeture(a)];
    await AsyncStorage.setItem(CLE_FERMEES, JSON.stringify(nouvelle.slice(-50))).catch(() => {});
    setFermees(nouvelle);
  }, []);

  const visibles = annonces
    .filter((a) => (a.emplacements ?? ["accueil"]).includes(emplacement))
    // Public ciblé : statuts_cibles = valeurs parmi gratuit / starter / premium
    .filter((a) => !a.statuts_cibles?.length || (!!statut && a.statuts_cibles.includes(statut)))
    // Une annonce qui vend un abonnement (bouton « premium » ou réduction) n'a aucun sens pour un abonné Premium
    .filter((a) => !(statut === "premium" && !a.statuts_cibles?.length && (a.action === "premium" || a.appliquer_aux_abonnements)))
    .filter((a) => !(a.fermable !== false && fermees.includes(cleFermeture(a))))
    .map((a) => ({
      annonce: a,
      titre: (langue === "en" && a.titre_en) || a.titre_fr,
      message: (langue === "en" && a.message_en) || a.message_fr || "",
      bouton: (langue === "en" && a.bouton_en) || a.bouton_fr || "",
    }));

  return { annonces: visibles, fermer };
}

/** Pourcentage de réduction actuellement appliqué aux abonnements (0 si aucune promotion). */
export function reductionAbonnementPct(planId?: string): number {
  let meilleur = 0;
  for (const a of annonces) {
    const pct = Number(a.reduction_pct);
    if (!a.appliquer_aux_abonnements || !Number.isFinite(pct) || pct <= 0 || pct >= 100) continue;
    if (planId && a.plans_concernes?.length && !a.plans_concernes.includes(planId)) continue;
    if (pct > meilleur) meilleur = pct;
  }
  return meilleur;
}

export function appliquerReduction(prix: number | null | undefined, planId?: string): { prix: number | null; original: number | null; pct: number } {
  if (prix == null) return { prix: null, original: null, pct: 0 };
  const pct = reductionAbonnementPct(planId);
  if (!pct) return { prix, original: null, pct: 0 };
  return { prix: Math.max(1, Math.round(prix * (1 - pct / 100))), original: prix, pct };
}

/** Hook : se met à jour quand les annonces sont (re)chargées. */
export function useReductionAbonnement(): number {
  const [, forcer] = useState(0);
  useEffect(() => {
    const cb = () => forcer((n) => n + 1);
    ecouteurs.add(cb);
    if (!chargees) chargerAnnonces();
    return () => {
      ecouteurs.delete(cb);
    };
  }, []);
  return reductionAbonnementPct();
}