

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { obtenirTaux } from "./taux.ts";

const TAUX_SECOURS: Record<string, number> = {
  XAF: 1, XOF: 1, CDF: 5.0, GHS: 0.02202, GNF: 15.2, KES: 0.2289,
  MWK: 3.09, NGN: 2.2371, RWF: 2.6091, TZS: 4.6759, UGX: 6.4, ZMW: 0.04,
};

export function convertirDepuisFcfa(montantFcfa: number, taux: number): number {
  const valeur = montantFcfa * taux;

  return taux >= 0.1 ? Math.round(valeur) : Math.max(0.01, Math.round(valeur * 100) / 100);
}

export async function prixPourDevise(
  admin: SupabaseClient,
  planId: string,
  devise: string,
  country = ""
): Promise<{ montant: number } | { erreur: "plan_introuvable" | "prix_invalide" }> {
  const { data: plan } = await admin.from("plans").select("prix, prix_par_devise, actif").eq("id", planId).maybeSingle();
  if (!plan || plan.actif === false) return { erreur: "plan_introuvable" };

  const surcharge = plan.prix_par_devise?.[devise];
  if (surcharge != null && Number.isFinite(Number(surcharge)) && Number(surcharge) > 0) {
    return { montant: Number(surcharge) };
  }

  let base = Number(plan.prix);
  if (!Number.isFinite(base) || base <= 0) return { erreur: "prix_invalide" };

  try {
    const { data: m } = await admin.from("app_config").select("valeur").eq("cle", "majoration_prix_pays").maybeSingle();
    const pct = Number(m?.valeur ? JSON.parse(m.valeur)[country] : NaN);
    if (Number.isFinite(pct)) base = Math.max(1, Math.round(base * (1 + pct / 100)));
  } catch {}
  if (devise === "XAF") return { montant: base };

  let taux: number | undefined;
  try {
    const tous = await obtenirTaux(admin);
    if (Number.isFinite(Number(tous[devise]))) taux = Number(tous[devise]);
  } catch {
  }
  if (!taux || !Number.isFinite(taux)) taux = TAUX_SECOURS[devise];
  if (!taux || !Number.isFinite(taux)) return { erreur: "prix_invalide" };
  return { montant: convertirDepuisFcfa(base, taux) };
}
