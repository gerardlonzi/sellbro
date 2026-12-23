import { useEffect, useState } from "react";
import { View, Pressable, ScrollView, StyleSheet, Alert, ActivityIndicator } from "react-native";
import { Text } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useLangue, t } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { enregistrerActivite } from "@/lib/audit/journal";
import { peutEcrire } from "@/lib/trial/gate";
import { afficherPaywall } from "@/lib/trial/paywall";
import { supprimerEnregistrement } from "@/lib/database/supprimer";
import { EnteteEcran } from "@/components/UI";

import { genererRecuPdf } from "@/lib/export/genererPdf";

type Vente = {
  id: string; quantite: number; prix_unitaire: number; produit_nom: string | null; client_nom: string | null;
  client_telephone: string | null; mode_paiement: string | null; source: string; audio_url: string | null; created_at: string;
};

export default function DetailTransaction() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const { showToast } = useToast();
  const { formater } = useCurrency();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [vente, setVente] = useState<Vente | null>(null);
  const [lignesTransaction, setLignesTransaction] = useState<{ nom: string; quantite: number; prixUnitaire: number }[]>([]);
  const [chargement, setChargement] = useState(true);
  const [enregistrement, setEnregistrement] = useState(false);

  useEffect(() => {
    charger();
  }, [id]);

  async function charger() {
    setChargement(true);
    const v = (await database.get("ventes").find(id)) as any;

    let transactionId: string | null = null;
    try { transactionId = JSON.parse(v.donneesSupplementairesJson || "{}").transactionId ?? null; } catch {}
    if (transactionId) {
      const toutes = (await database.get("ventes").query(Q.where("user_id", v.userId)).fetch()) as any[];
      setLignesTransaction(
        toutes
          .filter((x) => {
            try { return JSON.parse(x.donneesSupplementairesJson || "{}").transactionId === transactionId; } catch { return false; }
          })
          .map((x) => ({ nom: x.produitNom ?? "—", quantite: x.quantite, prixUnitaire: x.prixUnitaire }))
      );
    } else {
      setLignesTransaction([{ nom: v.produitNom ?? "—", quantite: v.quantite, prixUnitaire: v.prixUnitaire }]);
    }
    setVente({
      id: v.id, quantite: v.quantite, prix_unitaire: v.prixUnitaire, produit_nom: v.produitNom, client_nom: v.clientNom,
      client_telephone: v.clientTelephone ?? null,
      mode_paiement: v.modePaiement, source: v.source, audio_url: v.audioUrl,
      created_at: v.creeLe ? v.creeLe.toISOString() : new Date().toISOString(),
    });
    setChargement(false);
  }

  async function supprimer() {
    Alert.alert(t("categories_supprimer_confirmer", langue), "", [
      { text: t("popup_non", langue), style: "cancel" },
      {
        text: t("categories_supprimer_confirmer", langue),
        style: "destructive",
        onPress: async () => {
          if (enregistrement) return;
          if (!(await peutEcrire())) { afficherPaywall(langue, () => router.push("/premium")); return; }
          setEnregistrement(true);
          try {
            const enreg = await database.get("ventes").find(id);
            const nomProduit = (enreg as any).produitNom ?? "produit";
            const quantite = (enreg as any).quantite ?? 1;
            await database.write(async () => { await supprimerEnregistrement("ventes", enreg as any); });
            await enregistrerActivite("vente", "suppression", `Vente supprimée : ${quantite} × ${nomProduit}`);
            showToast(t("toast_supprime", langue), "success");
            router.back();
          } finally {
            setEnregistrement(false);
          }
        },
      },
    ]);
  }

  if (chargement) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!vente) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, padding: 14, paddingTop: 50 }}>
        <EnteteEcran titre="—" onRetour={() => router.back()} />
      </View>
    );
  }

  const total = lignesTransaction.length > 0
    ? lignesTransaction.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0)
    : vente.quantite * vente.prix_unitaire;
  const nbArticles = lignesTransaction.reduce((s, l) => s + l.quantite, 0);
  const iconeSource = vente.source === "vocal" ? "mic" : vente.source === "scan" ? "camera" : "edit-3";

  async function partagerRecu() {
    if (enregistrement) return;
    setEnregistrement(true);
    try {
      await genererRecuPdf(vente!.client_nom, vente!.client_telephone, lignesTransaction, total, langue);
    } finally {
      setEnregistrement(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingTop: 50, paddingBottom: 24 }}>
        <EnteteEcran titre={t("commandes_titre", langue)} onRetour={() => router.back()} />

        <View style={[styles.hero, { backgroundColor: colors.accentBg }]}>
          <View style={[styles.iconeHero, { backgroundColor: colors.accent }]}>
            <Feather name={iconeSource} size={18} color="#fff" />
          </View>
          <Text style={{ fontSize: 30, fontWeight: "800", color: colors.accent, marginTop: 12 }}>{formater(total)}</Text>
          <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 4 }}>
            {new Date(vente.created_at).toLocaleString(langue === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" })}
          </Text>
        </View>

        <Text style={[styles.titreSection, { color: colors.textMuted }]}>{t("x_articles", langue)} · {nbArticles}</Text>
        <View style={[styles.groupe, { borderTopColor: colors.border }]}>
          {lignesTransaction.map((l, i) => (
            <View key={`${l.nom}-${i}`} style={[styles.ligneArticle, { borderBottomColor: colors.border }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>{l.nom}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{l.quantite} × {formater(l.prixUnitaire)}</Text>
              </View>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "700", marginLeft: 12 }}>{formater(l.quantite * l.prixUnitaire)}</Text>
            </View>
          ))}
          <View style={styles.ligneTotal}>
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{t("x_total", langue)}</Text>
            <Text style={{ color: colors.accent, fontSize: 16, fontWeight: "800" }}>{formater(total)}</Text>
          </View>
        </View>

        <Text style={[styles.titreSection, { color: colors.textMuted, marginTop: 22 }]}>{t("x_details", langue)}</Text>
        <View style={[styles.groupe, { borderTopColor: colors.border }]}>
          <Ligne label={t("nouvelle_creance_personne", langue)} valeur={vente.client_nom ?? "—"} colors={colors} />
          {vente.client_telephone ? <Ligne label={t("x_telephone", langue)} valeur={vente.client_telephone} colors={colors} /> : null}
          <Ligne label={t("x_paiement", langue)} valeur={vente.mode_paiement ?? "—"} colors={colors} />
          <Ligne label={t("x_source", langue)} valeur="" icone={iconeSource} colors={colors} />
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 26 }}>
          <Pressable style={[styles.boutonAction, { backgroundColor: colors.accent }]} onPress={partagerRecu} disabled={enregistrement}>
            <Feather name="share-2" size={15} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 13.5, fontWeight: "700" }}>{t("recu_partager", langue)}</Text>
          </Pressable>
          <Pressable style={[styles.boutonAction, { backgroundColor: colors.dangerBg }]} onPress={supprimer}>
            <Feather name="trash-2" size={15} color={colors.danger} />
            <Text style={{ color: colors.danger, fontSize: 13.5, fontWeight: "600" }}>{t("categories_supprimer_confirmer", langue)}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

function Ligne({ label, valeur, colors, icone }: any) {
  return (
    <View style={[styles.ligne, { borderBottomColor: colors.border }]}>
      <Text style={{ fontSize: 13.5, color: colors.textSecondary }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icone && <Feather name={icone} size={14} color={colors.textMuted} />}
        <Text style={{ fontSize: 13.5, fontWeight: "600", color: colors.textPrimary }}>{valeur}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 20, alignItems: "center", paddingVertical: 22, marginTop: 6, marginBottom: 24 },
  iconeHero: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  titreSection: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 6 },
  groupe: { borderTopWidth: StyleSheet.hairlineWidth },
  ligneArticle: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  ligneTotal: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14 },
  ligne: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  boutonAction: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, borderRadius: 12 },
});
