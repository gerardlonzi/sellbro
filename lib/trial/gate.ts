import { useEffect, useState } from "react";
import { estEssaiActifLocal } from "./deviceTrial";
import { etatPlanActuel, rafraichirPlan } from "@/lib/plan/planStore";

export async function peutEcrire(): Promise<boolean> {
  let plan = etatPlanActuel();

  if (!plan.verifie) {
    await rafraichirPlan().catch(() => {});
    plan = etatPlanActuel();
  }
  if (plan.planId !== "gratuit") return true;

  return await estEssaiActifLocal();
}

export function usePeutEcrire(): boolean {
  const [peut, setPeut] = useState(true);

  useEffect(() => {
    let actif = true;
    peutEcrire().then((v) => {
      if (actif) setPeut(v);
    });
    return () => {
      actif = false;
    };
  }, []);

  return peut;
}