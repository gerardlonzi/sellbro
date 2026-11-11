

import { useEffect, useRef, useState } from "react";
import { View, Pressable, ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "@/components/Texte";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase/client";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useLangue, t } from "@/lib/i18n";
import { usePays } from "@/lib/pays/PaysProvider";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { rafraichirPlan } from "@/lib/plan/planStore";
import { avecTimeout } from "@/lib/timeout";

type Etape = "pret" | "attente" | "succes" | "echec";

const TIMEOUT_ATTENTE_MS = 3 * 60 * 1000;

export default function Paiement() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const { showToast } = useToast();
  const { pays } = usePays();
  const { devise } = useCurrency();

  const { plan: planParam } = useLocalSearchParams<{ plan?: string }>();

  const [etape, setEtape] = useState<Etape>("pret");

  const [chargement, setChargement] = useState(true);
  const [erreurInit, setErreurInit] = useState(false);
  const [messageErreur, setMessageErreur] = useState<string | null>(null);
  const [delaiDepasse, setDelaiDepasse] = useState(false);
  const [transactionId, setTransactionId] = useState<string | null>(null);

  const [recap, setRecap] = useState<{ plan: string; montant: number; devise: string } | null>(null);

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      try {

        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user) {
          setChargement(false);
          return;
        }

        const ilYa30Min = new Date(Date.now() - 30 * 60 * 1000).toISOString();

        const { data: enAttente } = await avecTimeout(
          supabase
            .from("payment_transactions")
            .select("id")
            .eq("user_id", user.id)
            .eq("status", "pending")
            .gte("created_at", ilYa30Min)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          8000
        );
        if (enAttente) {

          const { data: verif } = await avecTimeout(
            supabase.functions.invoke("verify-payment", { body: { transaction_id: enAttente.id } }),
            15000
          ).catch(() => ({ data: null }));
          if (verif?.status === "success") {
            setTransactionId(enAttente.id);
            setEtape("attente");
            await onSucces();
            return;
          }
          if (verif?.status === "failed" || verif?.status === "cancelled") {
            onEchec();
            return;
          }
        }

        payer();
      } catch {

        setChargement(false);
        setErreurInit(true);
      }
    })();
    return () => nettoyer();
  }, []);

  function nettoyer() {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function ecouter(txId: string) {
    nettoyer();
    setDelaiDepasse(false);

    channelRef.current = supabase
      .channel(`paiement-${txId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "payment_transactions",
          filter: `id=eq.${txId}`,
        },
        (payload) => {
          const statut = (payload.new as { status?: string }).status;
          if (statut === "success") onSucces();
          else if (statut === "failed" || statut === "cancelled") onEchec();
        }
      )
      .subscribe();

    timerRef.current = setTimeout(() => setDelaiDepasse(true), TIMEOUT_ATTENTE_MS);
  }

  async function onSucces() {
    nettoyer();

    await rafraichirPlan();
    setEtape("succes");
    setTimeout(() => router.replace("/(tabs)/accueil"), 2500);
  }

  function onEchec() {
    nettoyer();
    setEtape("echec");
  }

  async function payer() {
    setChargement(true);
    setErreurInit(false);
    setMessageErreur(null);
    try {

      const brut = planParam ?? (await AsyncStorage.getItem("plan_choisi_en_attente"));
      const planChoisi: "starter" | "premium" = brut === "starter" ? "starter" : "premium";
      const { data, error } = await avecTimeout(
        supabase.functions.invoke("create-checkout", {
          body: { country: pays.code, currency: devise.code, plan_id: planChoisi },
        }),
        20000
      );
      if (error || !data?.checkout_url || !data?.transaction_id) {
        console.warn("create-checkout a échoué :", error ?? data);

        let message = t("paiement_erreur_initiation", langue);
        try {
          const corps = (await (error as any)?.context?.json()) ?? data;
          if (corps?.code) {
            const cle = `paiement_err_${corps.code}`;
            const traduit = t(cle as any, langue);
            if (traduit && traduit !== cle) message = traduit;
          }
        } catch {}
        showToast(message, "error");
        setErreurInit(true);
        return;
      }

      if (data.plan_id !== planChoisi) {
        console.warn("Plan facturé ≠ plan choisi :", { demande: planChoisi, recu: data.plan_id });
        showToast(t("paiement_erreur_plan", langue), "error");
        setMessageErreur(t("paiement_erreur_plan", langue));
        setErreurInit(true);
        return;
      }
      setRecap({ plan: planChoisi, montant: Number(data.amount), devise: String(data.currency ?? "") });
      setTransactionId(data.transaction_id);
      setEtape("attente");
      ecouter(data.transaction_id);

      await WebBrowser.openAuthSessionAsync(data.checkout_url, "cikap://premium/retour");

      verifierSilencieux(data.transaction_id);
    } catch {
      showToast(t("connexion_requise", langue), "error");
      setErreurInit(true);
    } finally {
      setChargement(false);
    }
  }

  async function verifierSilencieux(txId: string) {
    try {
      const { data } = await avecTimeout(
        supabase.functions.invoke("verify-payment", { body: { transaction_id: txId } }),
        20000
      );
      if (data?.status === "success") await onSucces();
      else if (data?.status === "failed" || data?.status === "cancelled") onEchec();
    } catch {
    }
  }

  async function verifier() {
    if (!transactionId) return;
    setChargement(true);
    try {
      const { data, error } = await avecTimeout(
        supabase.functions.invoke("verify-payment", { body: { transaction_id: transactionId } }),
        20000
      );
      if (error) {
        showToast(t("connexion_requise", langue), "error");
        return;
      }
      if (data?.status === "success") await onSucces();
      else if (data?.status === "failed" || data?.status === "cancelled") onEchec();
      else showToast(t("paiement_attente_texte", langue), "info");
    } catch {
      showToast(t("connexion_requise", langue), "error");
    } finally {
      setChargement(false);
    }
  }

  function reessayer() {
    nettoyer();
    setTransactionId(null);
    setEtape("pret");

    payer();
  }

  if (etape === "succes") {
    return (
      <View style={[styles.centre, { backgroundColor: colors.background }]}>
        <Feather name="check-circle" size={56} color={colors.success} />
        <Text style={[styles.titre, { color: colors.textPrimary, marginTop: 16 }]}>{t("paiement_succes_titre", langue)}</Text>
        <Text style={[styles.texte, { color: colors.textSecondary }]}>{t("paiement_succes_texte", langue)}</Text>
        <Pressable onPress={() => router.replace("/(tabs)/accueil")} style={[styles.bouton, { backgroundColor: colors.accent, marginTop: 24 }]}>
          <Text style={styles.boutonTexte}>{t("bienvenue_essai_ok", langue)}</Text>
        </Pressable>
      </View>
    );
  }

  if (etape === "echec") {
    return (
      <View style={[styles.centre, { backgroundColor: colors.background }]}>
        <Feather name="x-circle" size={56} color={colors.danger} />
        <Text style={[styles.titre, { color: colors.textPrimary, marginTop: 16 }]}>{t("paiement_echec_titre", langue)}</Text>
        <Text style={[styles.texte, { color: colors.textSecondary }]}>{t("paiement_echec_texte", langue)}</Text>
        <Pressable onPress={reessayer} style={[styles.bouton, { backgroundColor: colors.accent, marginTop: 24 }]}>
          <Text style={styles.boutonTexte}>{t("paiement_reessayer", langue)}</Text>
        </Pressable>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t("otp_changer_email_annuler", langue)}</Text>
        </Pressable>
      </View>
    );
  }

  if (etape === "attente") {
    return (
      <View style={[styles.centre, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={[styles.titre, { color: colors.textPrimary, marginTop: 20 }]}>{t("paiement_redirection_titre", langue)}</Text>
        <Text style={[styles.texte, { color: colors.textSecondary }]}>{t("paiement_redirection_texte", langue)}</Text>
        {recap && (
          <View style={[styles.recap, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t("paiement_recap_plan", langue)}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "800", marginTop: 2 }}>
              {recap.plan === "starter" ? "Starter" : "Premium"} · {recap.montant.toLocaleString()} {recap.devise}
            </Text>
          </View>
        )}
        {delaiDepasse && (
          <Pressable
            onPress={verifier}
            disabled={chargement}
            style={[styles.bouton, { backgroundColor: colors.accent, marginTop: 24, opacity: chargement ? 0.6 : 1 }]}
          >
            <Text style={styles.boutonTexte}>{chargement ? "..." : t("paiement_verifier", langue)}</Text>
          </Pressable>
        )}
        <Pressable onPress={reessayer} style={{ marginTop: 20 }}>
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t("otp_changer_email_annuler", langue)}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.centre, { backgroundColor: colors.background }]}>
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.retour}>
        <Feather name="arrow-left" size={22} color={colors.textPrimary} />
      </Pressable>

      {chargement ? (
        <>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[styles.titre, { color: colors.textPrimary, marginTop: 16 }]}>{t("paiement_redirection_titre", langue)}</Text>
          <Text style={[styles.texte, { color: colors.textSecondary, marginTop: 8 }]}>
            {t("paiement_redirection_texte", langue)}
          </Text>
        </>
      ) : erreurInit ? (
        <>
          <Feather name="alert-circle" size={48} color={colors.danger} />
          <Text style={[styles.titre, { color: colors.textPrimary, marginTop: 16 }]}>{t("paiement_redirection_titre", langue)}</Text>
          <Text style={[styles.texte, { color: colors.textSecondary, marginTop: 8 }]}>
            {messageErreur ?? t("paiement_erreur_initiation", langue)}
          </Text>
          <Pressable
            onPress={payer}
            style={[styles.bouton, { backgroundColor: colors.accent, marginTop: 28 }]}
          >
            <Text style={styles.boutonTexte}>{t("paiement_reessayer", langue)}</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centre: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center" },
  retour: { position: "absolute", top: 50, left: 24, zIndex: 1 },
  titre: { fontSize: 18, fontWeight: "600", textAlign: "center", marginBottom: 6 },
  texte: { fontSize: 13, textAlign: "center", lineHeight: 20, marginTop: 8 },
  recap: { alignSelf: "stretch", borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 20, alignItems: "center" },
  bouton: { paddingVertical: 14, borderRadius: 8, alignItems: "center", alignSelf: "stretch" },
  boutonTexte: { color: "#fff", fontSize: 15, fontWeight: "600" },
});
