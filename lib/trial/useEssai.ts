import { useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { obtenirEtatEssaiLocal, demarrerOuVerifierEssaiGratuit, EtatEssai } from "./deviceTrial";
import { usePlanActuel } from "@/lib/plan/usePlanActuel";
import { supabase } from "@/lib/supabase/client";

export type Statut = "TRIAL" | "FREE" | "PRO";

export function calculerStatut(estPremium: boolean, essaiActif: boolean): Statut {
  if (estPremium) return "PRO";
  if (essaiActif) return "TRIAL";
  return "FREE";
}

export function aAccesComplet(statut: Statut): boolean {
  return statut === "PRO" || statut === "TRIAL";
}

const CLE_CONFIG_ESSAI = "config_essai_cache";

export type ConfigEssai = { dureeTotale: number | null; prix: number | null };

async function lireCacheConfig(): Promise<ConfigEssai> {
  try {
    const brut = await AsyncStorage.getItem(CLE_CONFIG_ESSAI);
    if (brut) return JSON.parse(brut) as ConfigEssai;
  } catch {}
  return { dureeTotale: null, prix: null };
}

async function chargerConfigEssai(): Promise<ConfigEssai> {
  try {
    const [cfg, planPro] = await Promise.all([
      supabase.from("app_config").select("valeur").eq("cle", "duree_essai_jours").single(),
      supabase.from("plans").select("prix").eq("id", "premium").single(),
    ]);
    const dureeTotale = cfg.data?.valeur ? parseInt(cfg.data.valeur, 10) : null;

    const brut = planPro.data?.prix;
    const prix = typeof brut === "number" && Number.isFinite(brut) ? brut : null;
    const config: ConfigEssai = {
      dureeTotale: dureeTotale && Number.isFinite(dureeTotale) && dureeTotale > 0 ? dureeTotale : null,
      prix,
    };
    await AsyncStorage.setItem(CLE_CONFIG_ESSAI, JSON.stringify(config));
    return config;
  } catch {

    return lireCacheConfig();
  }
}

export type EssaiInfo = {
  estPremium: boolean;
  actif: boolean;
  statut: Statut;
  joursRestants: number;
  dureeTotale: number | null;
  prix: number | null;
  dateFin: string | null;
  pret: boolean;

  verifie: boolean;

  planVerifie: boolean;
  recharger: () => Promise<void>;
};

export function useEssai(): EssaiInfo {
  const { planId, pret: planPret, verifie: planVerifie } = usePlanActuel();
  const [etat, setEtat] = useState<EtatEssai>({ actif: false, joursRestants: 0, dateFin: null, connu: false });
  const [config, setConfig] = useState<ConfigEssai>({ dureeTotale: null, prix: null });
  const [pret, setPret] = useState(false);

  useEffect(() => {
    let actif = true;
    (async () => {

      const [local, configCachee] = await Promise.all([obtenirEtatEssaiLocal(), lireCacheConfig()]);
      if (actif) {
        setEtat(local);
        setConfig(configCachee);
        setPret(true);
      }

      try {
        const serveur = await demarrerOuVerifierEssaiGratuit();
        const localAJour = await obtenirEtatEssaiLocal();
        if (actif) setEtat(localAJour.actif || serveur.actif ? localAJour : serveur);

        const conf = await chargerConfigEssai();
        if (actif) setConfig(conf);
      } catch {
      }
    })();
    return () => {
      actif = false;
    };
  }, []);

  const estPremium = planId !== "gratuit";
  const statut = calculerStatut(estPremium, etat.actif);

  const verifie = planVerifie && (estPremium || etat.connu);

  const recharger = useCallback(async () => {
    const serveur = await demarrerOuVerifierEssaiGratuit();
    const local = await obtenirEtatEssaiLocal();
    setEtat(local.actif || serveur.actif ? local : serveur);
    const conf = await chargerConfigEssai();
    setConfig(conf);
  }, []);

  return {
    estPremium,

    actif: estPremium || etat.actif,
    statut,

    joursRestants: etat.dateFin ? etat.joursRestants : 0,
    dureeTotale: config.dureeTotale,
    prix: config.prix,
    dateFin: etat.dateFin,
    recharger,

    pret: planPret && pret,
    verifie,
    planVerifie,
  };
}