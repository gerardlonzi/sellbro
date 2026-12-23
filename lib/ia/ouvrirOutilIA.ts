import { router } from "expo-router";
import { Alert } from "react-native";
import { Langue, t } from "@/lib/i18n";
import { afficherPaywall } from "@/lib/trial/paywall";
import { quotaIAAtteint } from "@/lib/plan/usageIA";

export function ouvrirOutilIA(route: "/scan-facture" | "/vente/vocal", acces: boolean, langue: Langue) {
  if (!acces) {
    afficherPaywall(langue, () => router.push("/premium"), { raison: "ia" });
    return;
  }
  if (quotaIAAtteint(route === "/scan-facture" ? "scan" : "vocal")) {
    Alert.alert(t("quota_atteint_titre", langue), t("quota_atteint", langue));
    return;
  }
  router.push(route);
}
