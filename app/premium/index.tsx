import { useEffect, useState } from "react";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLangue, t } from "@/lib/i18n";
import { useConnexion } from "@/lib/useConnexion";
import { useToast } from "@/lib/toast/ToastProvider";
import { chargerPlans } from "@/lib/plan/quotas";
import { usePays } from "@/lib/pays/PaysProvider";
import { prixAbonnementFcfa } from "@/lib/currency/taux";

import { EcranPlan, PlanId } from "@/components/PlanBloc";

export default function OnboardingPlan() {
  const { langue } = useLangue();
  const { pays } = usePays();
  const enLigne = useConnexion();
  const { showToast } = useToast();
  const [planChoisi, setPlanChoisi] = useState<PlanId>("premium");

  const [prixParPlan, setPrixParPlan] = useState<Partial<Record<PlanId, number | null>>>({});

  useEffect(() => {
    chargerPlans()
      .then((plans) => {
        const avecMajoration = (p?: number | null) => (p == null ? null : prixAbonnementFcfa(p, pays.code));
        setPrixParPlan({ starter: avecMajoration(plans.starter?.prix), premium: avecMajoration(plans.premium?.prix) });
      })
      .catch(() => {});
  }, []);

  async function continuer() {

    if (!enLigne) {
      showToast(t("erreur_connexion_requise", langue), "error");
      return;
    }

    await AsyncStorage.setItem("plan_choisi_en_attente", planChoisi);

    router.push({ pathname: "/premium/paiement", params: { plan: planChoisi } });
  }

  return (
    <EcranPlan
      plans={["starter", "premium"]}
      planChoisi={planChoisi}
      onChoisir={setPlanChoisi}
      prixParPlan={prixParPlan}
      onContinuer={continuer}
      onRetour={() => router.back()}
      notes={[t("paiement_checkout_info", langue)]}
    />
  );
}
