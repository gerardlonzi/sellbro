import { useState } from "react";
import { View, ScrollView, Pressable, Linking, ActivityIndicator } from "react-native";
import { Text } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Q } from "@nozbe/watermelondb";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { database } from "@/lib/database";
import { obtenirUserId } from "@/lib/auth/userCache";
import { useRechargerSiModifie } from "@/lib/useRechargerSiModifie";
import { EnteteEcran } from "@/components/UI";

type Ligne = { id: string; type: "achat" | "depense"; libelle: string; montant: number; date: Date };

export default function FicheFournisseur() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const fr = langue === "fr";
  const { formaterCompact } = useCurrency();
  const { nom: nomParam } = useLocalSearchParams<{ nom: string }>();
  const nom = decodeURIComponent(String(nomParam ?? ""));
  const [chargement, setChargement] = useState(true);
  const [info, setInfo] = useState<{ telephone: string | null; adresse: string | null; email: string | null; contact: string | null; montantDu: number } | null>(null);
  const [lignes, setLignes] = useState<Ligne[]>([]);

  useRechargerSiModifie(charger, [nom]);

  async function charger() {
    const userId = await obtenirUserId();
    if (!userId) { setChargement(false); return; }
    const fournisseurs = (await database.get("fournisseurs").query(Q.where("user_id", userId)).fetch()) as any[];
    const f = fournisseurs.find((x) => (x.nom ?? "").trim().toLowerCase() === nom.trim().toLowerCase());
    if (f) {
      let supp: any = {};
      try { supp = JSON.parse(f.donneesSupplementairesJson || "{}"); } catch {}
      setInfo({ telephone: f.telephone ?? null, adresse: f.adresse ?? null, email: supp.email ?? null, contact: supp.contact ?? null, montantDu: f.montantDu ?? 0 });
    } else setInfo(null);

    const achats = (await database.get("achats").query(Q.where("user_id", userId), Q.sortBy("cree_le", Q.desc)).fetch()) as any[];
    const depenses = (await database.get("depenses").query(Q.where("user_id", userId), Q.sortBy("cree_le", Q.desc)).fetch()) as any[];
    const cible = nom.trim().toLowerCase();
    const l: Ligne[] = [];
    for (const a of achats) {
      if ((a.fournisseurNom ?? "").trim().toLowerCase() === cible) l.push({ id: a.id, type: "achat", libelle: a.description || (fr ? "Achat" : "Purchase"), montant: a.montant, date: a.creeLe });
    }
    for (const d of depenses) {
      let supp: any = {};
      try { supp = JSON.parse(d.donneesSupplementairesJson || "{}"); } catch {}
      if ((supp.fournisseur_nom ?? "").trim().toLowerCase() === cible) l.push({ id: d.id, type: "depense", libelle: d.description || d.categorie, montant: d.montant, date: d.creeLe });
    }
    l.sort((x, y) => y.date.getTime() - x.date.getTime());
    setLignes(l);
    setChargement(false);
  }

  const totalAchats = lignes.filter((x) => x.type === "achat").reduce((s, x) => s + x.montant, 0);
  const totalDepenses = lignes.filter((x) => x.type === "depense").reduce((s, x) => s + x.montant, 0);
  const tel = info?.telephone;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 14, paddingTop: 50 }}>
      <EnteteEcran titre={nom} onRetour={() => router.back()} />
      {chargement ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <Stat colors={colors} libelle={fr ? "Total achats" : "Total purchases"} valeur={formaterCompact(totalAchats)} />
            <Stat colors={colors} libelle={fr ? "Total dépenses" : "Total expenses"} valeur={formaterCompact(totalDepenses)} />
            <Stat colors={colors} libelle={fr ? "Reste dû" : "Balance due"} valeur={formaterCompact(info?.montantDu ?? 0)} danger={(info?.montantDu ?? 0) > 0} />
          </View>

          {info && (info.telephone || info.adresse || info.email || info.contact) ? (
            <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12, gap: 8 }}>
              {info.contact ? <Info colors={colors} icone="user" texte={info.contact} /> : null}
              {info.telephone ? <Info colors={colors} icone="phone" texte={info.telephone} /> : null}
              {info.email ? <Info colors={colors} icone="mail" texte={info.email} /> : null}
              {info.adresse ? <Info colors={colors} icone="map-pin" texte={info.adresse} /> : null}
              {tel ? (
                <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                  <Pressable onPress={() => Linking.openURL(`tel:${tel}`)} style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accentBg }}>
                    <Feather name="phone" size={14} color={colors.accent} />
                    <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 12.5 }}>{fr ? "Appeler" : "Call"}</Text>
                  </Pressable>
                  <Pressable onPress={() => Linking.openURL(`https://wa.me/${tel.replace(/[^0-9]/g, "")}`)} style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 10, borderRadius: 12, backgroundColor: "#1D9E75" }}>
                    <MaterialCommunityIcons name="whatsapp" size={15} color="#fff" />
                    <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12.5 }}>WhatsApp</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}

          <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: "700", marginBottom: 8, marginTop: 4 }}>
            {fr ? "HISTORIQUE" : "HISTORY"} ({lignes.length})
          </Text>
          {lignes.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 20 }}>{fr ? "Aucune opération avec ce fournisseur." : "No transactions with this supplier."}</Text>
          ) : (
            lignes.map((x) => (
              <View key={`${x.type}-${x.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: x.type === "achat" ? colors.accentBg : colors.dangerBg }}>
                  <Feather name={x.type === "achat" ? "shopping-cart" : "credit-card"} size={15} color={x.type === "achat" ? colors.accent : colors.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: "600" }}>{x.libelle}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>{x.date.toLocaleDateString(fr ? "fr-FR" : "en-US")}</Text>
                </View>
                <Text style={{ color: colors.textPrimary, fontSize: 13.5, fontWeight: "700" }}>{formaterCompact(x.montant)}</Text>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Stat({ colors, libelle, valeur, danger }: any) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 10 }}>
      <Text numberOfLines={1} style={{ color: colors.textMuted, fontSize: 10.5 }}>{libelle}</Text>
      <Text numberOfLines={1} style={{ color: danger ? colors.danger : colors.textPrimary, fontSize: 14, fontWeight: "800", marginTop: 3 }}>{valeur}</Text>
    </View>
  );
}

function Info({ colors, icone, texte }: any) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Feather name={icone} size={14} color={colors.textMuted} />
      <Text style={{ color: colors.textPrimary, fontSize: 13, flex: 1 }}>{texte}</Text>
    </View>
  );
}
