import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Dernière version des plans lue en ligne (prix inclus) : affichée hors ligne à la place de toute valeur en dur. */
const CLE_CACHE_PLANS = "plans_cache_v1";

export type PlanId = "gratuit" | "starter" | "premium";

export type Plan = {
  id: PlanId;
  nom: string;
  actif: boolean;
  
  prix: number | null;
  dureeEssaiJours: number | null;
  estEssaiGratuit: boolean;
  quotaVocal: number;
  quotaScan: number;
  quotaProduits: number | null;
  quotaCreances: number | null;
  historiqueJours: number | null;
  rapportsMax: "jour" | "semaine" | "mois" | "semestre" | "annee";
  exportComptable: boolean;
  sauvegardeCloud: boolean;
  multiEmployes: boolean;
  supportPrioritaire: boolean;
  factures: boolean;
fournisseurs: boolean;
depenses: boolean;
};










export const PLANS_PAR_DEFAUT: Record<PlanId, Plan> = {
  gratuit: {
    id: "gratuit", nom: "Gratuit", actif: true, prix: null, dureeEssaiJours: null, estEssaiGratuit: true,
    quotaVocal: 0, quotaScan: 0, quotaProduits: 20, quotaCreances: null,
    
    
    historiqueJours: null, rapportsMax: "semaine",
    exportComptable: false, sauvegardeCloud: false, multiEmployes: false, supportPrioritaire: false,
    factures: true, fournisseurs: true, depenses: true,
  },
  starter: {
    id: "starter", nom: "Starter", actif: true, prix: null, dureeEssaiJours: null, estEssaiGratuit: false,
    quotaVocal: 0, quotaScan: 0, quotaProduits: 200, quotaCreances: null,
    historiqueJours: null, rapportsMax: "mois",
    exportComptable: true, sauvegardeCloud: true, multiEmployes: false, supportPrioritaire: false,
    factures: true, fournisseurs: true, depenses: true,
  },
  premium: {
    id: "premium", nom: "Premium", actif: true, prix: null, dureeEssaiJours: null, estEssaiGratuit: false,
    quotaVocal: 300, quotaScan: 570, quotaProduits: null, quotaCreances: null,
    historiqueJours: null, rapportsMax: "annee",
    exportComptable: true, sauvegardeCloud: true, multiEmployes: true, supportPrioritaire: true,
    factures: true, fournisseurs: true, depenses: true,
  },
};

let planCache: Record<PlanId, Plan> | null = null;

export async function chargerPlans(): Promise<Record<PlanId, Plan>> {
  if (planCache) return planCache;

  
  
  let data: any[] | null = null;
  let error: any = null;
  try {
    const res = await avecTimeout(supabase.from("plans").select("*"), 5000);
    data = res.data;
    error = res.error;
  } catch (e) {
    error = e;
  }

  if (error || !data) {
    console.warn("Impossible de lire les plans depuis Supabase : dernière version connue.");
    try {
      const brut = await AsyncStorage.getItem(CLE_CACHE_PLANS);
      if (brut) return { ...PLANS_PAR_DEFAUT, ...(JSON.parse(brut) as Record<PlanId, Plan>) };
    } catch {}
    return PLANS_PAR_DEFAUT;
  }

  const resultat = { ...PLANS_PAR_DEFAUT };
  for (const ligne of data) {
    resultat[ligne.id as PlanId] = {
      id: ligne.id,
      nom: ligne.nom,
      actif: ligne.actif,
      prix: ligne.prix,
      dureeEssaiJours: ligne.duree_essai_jours ?? null,
      estEssaiGratuit: ligne.est_essai_gratuit ?? false,
      quotaVocal: ligne.quota_vocal,
      quotaScan: ligne.quota_scan,
      quotaProduits: ligne.quota_produits,
      quotaCreances: ligne.quota_creances,
      historiqueJours: ligne.historique_jours,
      rapportsMax: ligne.rapports_max,
      exportComptable: ligne.export_comptable,
      sauvegardeCloud: ligne.sauvegarde_cloud,
      multiEmployes: ligne.multi_employes,
      supportPrioritaire: ligne.support_prioritaire,
      factures: ligne.factures_actif,
      fournisseurs: ligne.fournisseurs_actif,
      depenses: ligne.depenses_actif,
    };
  }

  planCache = resultat;
  AsyncStorage.setItem(CLE_CACHE_PLANS, JSON.stringify(resultat)).catch(() => {});
  return resultat;
}

export function reinitialiserCachePlans() {
  planCache = null;
}

const ORDRE_PERIODES = ["jour", "semaine", "mois", "semestre", "annee"] as const;

export function periodesAutorisees(plan: Plan | undefined): typeof ORDRE_PERIODES[number][] {
  if (!plan) return ["jour", "semaine"]; 
  const indexMax = ORDRE_PERIODES.indexOf(plan.rapportsMax);
  return ORDRE_PERIODES.slice(0, indexMax + 1);
}