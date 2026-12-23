import { Plan, PlanId, chargerPlans, PLANS_PAR_DEFAUT } from "./quotas";
import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";
import { obtenirUserId } from "@/lib/auth/userCache";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const CLE_OVERRIDE = "plan_test_override";

const CLE_EXPIRATION = "plan_expiration";

export async function lireOverrideTest(): Promise<string | null> {
  if (!__DEV__) return null;
  return AsyncStorage.getItem(CLE_OVERRIDE);
}

type Etat = { planId: PlanId; plan: Plan | undefined; pret: boolean; verifie: boolean };

let etat: Etat = { planId: "gratuit", plan: PLANS_PAR_DEFAUT.gratuit, pret: false, verifie: false };
const abonnes = new Set<(e: Etat) => void>();

function notifier() {
  abonnes.forEach((cb) => cb(etat));
}

export function sAbonnerAuPlan(cb: (e: Etat) => void) {
  abonnes.add(cb);
  cb(etat);
  return () => abonnes.delete(cb);
}

export function etatPlanActuel() {
  return etat;
}

export function reinitialiserPlan() {
  etat = { planId: "gratuit", plan: PLANS_PAR_DEFAUT.gratuit, pret: true, verifie: false };
  AsyncStorage.multiRemove(["plan_actuel", CLE_EXPIRATION]).catch(() => {});
  notifier();
}

let rafraichissementEnCours: Promise<void> | null = null;

let tentativesRelance = 0;

export function rafraichirPlan(): Promise<void> {
  if (!rafraichissementEnCours) {
    rafraichissementEnCours = executerRafraichissement().finally(() => {
      rafraichissementEnCours = null;

      if (etat.verifie) {
        tentativesRelance = 0;
      } else if (tentativesRelance < 6) {
        tentativesRelance += 1;
        setTimeout(() => { rafraichirPlan().catch(() => {}); }, 4000 * tentativesRelance);
      }
    });
  }
  return rafraichissementEnCours;
}

async function executerRafraichissement(): Promise<void> {

  const override = await lireOverrideTest();
  let planLocal = (await AsyncStorage.getItem("plan_actuel")) as PlanId | null;

  if (planLocal && planLocal !== "gratuit") {
    const expiration = await AsyncStorage.getItem(CLE_EXPIRATION);
    if (expiration && new Date(expiration).getTime() <= Date.now()) {
      planLocal = null;
      await AsyncStorage.removeItem("plan_actuel");
    }
  }
  const planIdLocal = override ?? planLocal;
  if (planIdLocal && PLANS_PAR_DEFAUT[planIdLocal as PlanId]) {

    etat = { planId: planIdLocal as PlanId, plan: PLANS_PAR_DEFAUT[planIdLocal as PlanId], pret: true, verifie: true };
  } else {

    etat = { ...etat, plan: etat.plan ?? PLANS_PAR_DEFAUT.gratuit, pret: true };
  }
  notifier();

  try {
    const plans = await chargerPlans();

    if (override && plans[override as PlanId]) {
      etat = { planId: override as PlanId, plan: plans[override as PlanId], pret: true, verifie: true };
      notifier();
      return;
    }
    if (planLocal && plans[planLocal]) {
      etat = { planId: planLocal, plan: plans[planLocal], pret: true, verifie: true };
      notifier();
    }

    const userId = await obtenirUserId();
    if (!userId) {

      etat = { ...etat, pret: true, verifie: true };
      notifier();
      return;
    }

    let data: { plan_id?: string; date_expiration?: string | null } | null = null;
    let error: any = null;
    {
      const rpc = await avecTimeout(supabase.rpc("mon_plan"), 6000);
      if (!rpc.error && Array.isArray(rpc.data) && rpc.data.length > 0) {
        data = rpc.data[0];
      } else {
        const vue = await avecTimeout(supabase.from("plan_utilisateur").select("plan_id").eq("user_id", userId).maybeSingle(), 6000);
        data = vue.data;
        error = vue.error;
      }
    }
    const planIdNormalise = data?.plan_id;

    if (error) {

      etat = { ...etat, pret: true };
      notifier();
      return;
    }

    if (planIdNormalise && plans[planIdNormalise as PlanId]) {
      etat = { planId: planIdNormalise as PlanId, plan: plans[planIdNormalise as PlanId], pret: true, verifie: true };
      await AsyncStorage.setItem("plan_actuel", planIdNormalise);

      if (planIdNormalise === "gratuit") {
        await AsyncStorage.removeItem(CLE_EXPIRATION);
      } else if (data?.date_expiration) {
        await AsyncStorage.setItem(CLE_EXPIRATION, data.date_expiration);
      } else {
        const { data: abo } = await avecTimeout(supabase
          .from("abonnements")
          .select("date_expiration")
          .eq("user_id", userId)
          .eq("statut", "actif")
          .order("date_expiration", { ascending: false })
          .limit(1)
          .maybeSingle(), 6000);
        if (abo?.date_expiration) await AsyncStorage.setItem(CLE_EXPIRATION, abo.date_expiration);
      }
      notifier();
    } else if (!planIdNormalise) {

      etat = { planId: "gratuit", plan: plans.gratuit ?? PLANS_PAR_DEFAUT.gratuit, pret: true, verifie: true };
      await AsyncStorage.setItem("plan_actuel", "gratuit");
      await AsyncStorage.removeItem(CLE_EXPIRATION);
      notifier();
    }
  } catch {
    etat = { ...etat, pret: true };
    notifier();
  }
}