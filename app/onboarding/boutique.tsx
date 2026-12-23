import { useState } from "react";
import { View, Pressable } from "react-native";
import { Text } from "@/components/Texte";
import { EcranAuth, ChampAuth, ChampTelephone, SegmentChoix, EtiquetteAuth } from "@/components/EcranAuth";
import { BoutonPrimaire } from "@/components/UI";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useLangue, t, Langue } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { useConnexion } from "@/lib/useConnexion";
import { usePays } from "@/lib/pays/PaysProvider";
import { verifierLimiteAppareil, enregistrerInscriptionAppareil } from "@/lib/auth/limiteAppareil";
import { envoyerCodeEmail } from "@/lib/auth/emailVerification";
import { supabase } from "@/lib/supabase/client";

export default function OnboardingBoutique() {
  const {isDark, colors } = useTheme();
  const { langue, changerLangue } = useLangue();
  const { showToast } = useToast();
  const { devise } = useCurrency();
  const [nomBoutique, setNomBoutique] = useState("");
  const enLigne = useConnexion();
  const [verificationEnCours, setVerificationEnCours] = useState(false);
  const { pays } = usePays();
  const [telephone, setTelephone] = useState("");

  const [email, setEmail] = useState("");

  function emailValide(valeur: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valeur);
  }

  async function continuer() {

    if (!enLigne) {
      showToast(t("erreur_connexion_requise", langue), "error");
      return;
    }
    if (!emailValide(email)) {
      showToast(t("erreur_email_invalide", langue), "error");
      return;
    }

    setVerificationEnCours(true);

    const autorise = await verifierLimiteAppareil();
    if (!autorise) {
      setVerificationEnCours(false);
      showToast(t("erreur_trop_de_comptes", langue), "error");
      return;
    }

    await AsyncStorage.setItem("boutika_email", email);
    await AsyncStorage.setItem("boutika_nom_boutique", nomBoutique);
    await AsyncStorage.setItem("boutika_langue", langue);
    await AsyncStorage.setItem("boutika_devise", devise.code);
    await AsyncStorage.setItem("boutika_pays", pays.code);

    if (telephone.trim()) {
      await AsyncStorage.setItem("boutika_telephone", `${pays.indicatif}${telephone.replace(/\s/g, "")}`);
    }

    try {
      const { data: existe } = await supabase.rpc("email_existe", { p_email: email.trim().toLowerCase() });
      if (existe) {
        setVerificationEnCours(false);
        showToast(t("erreur_email_existe", langue), "error");
        return;
      }
    } catch {
    }

    const { error } = await envoyerCodeEmail(email);
    setVerificationEnCours(false);

    if (error) {
      showToast(error.message, "error");
      return;
    }

    await supabase.rpc("sauvegarder_profil_inscription", {
      p_email: email.trim().toLowerCase(),
      p_nom_boutique: nomBoutique.trim() || null,
      p_telephone: telephone.trim() ? `${pays.indicatif}${telephone.replace(/\s/g, "")}` : null,
      p_langue: langue,
      p_devise: devise.code,
      p_pays_code: pays.code,
    });

    await enregistrerInscriptionAppareil();
    router.push({ pathname: "/(auth)/verification-otp", params: { email } });
  }

  return (
    <EcranAuth
      titre={t("onboarding_titre_boutique", langue)}
      retour={false}
      pied={
        <Pressable onPress={() => router.push("/(auth)/connexion")} hitSlop={10}>
          <Text style={{color:isDark ? "#fff" : "#000", fontSize: 13.5, fontWeight: "600" }}>{t("deja_compte", langue)}</Text>
        </Pressable>
      }
    >
      <EtiquetteAuth>{t("label_nom_boutique", langue)}</EtiquetteAuth>
      <ChampAuth icone="shopping-bag" valeur={nomBoutique} onChange={setNomBoutique} placeholder={t("placeholder_nom_boutique", langue)} />

      <EtiquetteAuth>{t("label_email", langue)}</EtiquetteAuth>
      <ChampAuth icone="mail" valeur={email} onChange={setEmail} placeholder={t("placeholder_email", langue)} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />

      <EtiquetteAuth>{t("label_telephone_boutique", langue)}</EtiquetteAuth>
      <ChampTelephone indicatif={`${pays.drapeau} ${pays.indicatif}`} onIndicatif={() => router.push("/pays")} valeur={telephone} onChange={setTelephone} placeholder={t("placeholder_telephone", langue)} />

      <EtiquetteAuth>{t("label_langue", langue)}</EtiquetteAuth>
      <SegmentChoix<Langue>
        options={[{ valeur: "fr", label: "Français" }, { valeur: "en", label: "English" }]}
        valeur={langue}
        onChange={changerLangue}
      />

      <EtiquetteAuth>{t("label_devise", langue)}</EtiquetteAuth>
      <Pressable
        onPress={() => router.push("/devise")}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 15, marginBottom: 18, borderColor: colors.border, backgroundColor: isDark ? "rgba(18,28,25,0.82)" : "rgba(255,255,255,0.94)",
        }}
      >
        <Feather name="dollar-sign" size={18} color={colors.textMuted} />
        <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 15.5 }} numberOfLines={1}>{devise.nom}</Text>
        <Feather name="chevron-right" size={16} color={colors.textMuted} />
      </Pressable>

      <BoutonPrimaire texte={verificationEnCours ? t("verification_numero_encours", langue) : t("continuer", langue)} icone="arrow-right" onPress={continuer} disabled={verificationEnCours} />
    </EcranAuth>
  );
}
