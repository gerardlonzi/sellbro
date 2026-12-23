import { useCallback, useEffect, useState } from "react";
import { View, Pressable, ScrollView, StyleSheet, ActivityIndicator } from "react-native";
import { Text } from "@/components/Texte";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { supabase } from "@/lib/supabase/client";
import { identifiantCetAppareil, listerAppareilsMobile, retirerAppareilMobile, verifierAppareilMobile, type AppareilLigne } from "@/lib/auth/appareils";

/** Écran affiché quand le forfait n'autorise plus de nouvel appareil : retirer un appareil ou changer de forfait. */
export default function AppareilsLimite() {
  const { colors } = useTheme(); const { langue } = useLangue(); const fr = langue === "fr";
  const [liste, setListe] = useState<AppareilLigne[] | null>(null); const [moi, setMoi] = useState(""); const [occupe, setOccupe] = useState<string | null>(null); const [max, setMax] = useState<number | null>(null);
  const charger = useCallback(async () => { setListe(await listerAppareilsMobile()); setMoi(await identifiantCetAppareil()); }, []);
  useEffect(() => { void charger(); void verifierAppareilMobile().then((r) => setMax(r.max)); }, [charger]);
  const reessayer = async () => { const r = await verifierAppareilMobile(); if (r.ok) router.replace("/"); else { setMax(r.max); await charger(); } };
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={s.container}>
      <View style={[s.pastille, { backgroundColor: colors.surface, borderColor: colors.border }]}><Feather name="smartphone" size={26} color={colors.textPrimary} /></View>
      <Text style={{ fontSize: 22, fontWeight: "600", color: colors.textPrimary, marginTop: 14 }}>{fr ? "Limite d'appareils atteinte" : "Device limit reached"}</Text>
      <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6, lineHeight: 19 }}>
        {fr ? `Votre forfait autorise ${max ?? "un nombre limité d'"} appareil(s). Retirez-en un pour utiliser celui-ci, ou passez à un forfait supérieur.` : `Your plan allows ${max ?? "a limited number of"} device(s). Remove one to use this one, or upgrade your plan.`}
      </Text>
      <View style={[s.carte, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {!liste ? <ActivityIndicator style={{ margin: 20 }} /> : liste.map((a, i) => (
          <View key={a.id} style={[s.ligne, i < liste.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, color: colors.textPrimary }}>{a.nom ?? (fr ? "Appareil" : "Device")}{a.device_id === moi ? (fr ? "  (cet appareil)" : "  (this device)") : ""}</Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>{new Date(a.derniere_activite).toLocaleDateString()}</Text>
            </View>
            {a.device_id !== moi && (
              <Pressable disabled={occupe === a.id} onPress={async () => { setOccupe(a.id); await retirerAppareilMobile(a.id); await reessayer(); setOccupe(null); }} style={[s.retirer, { borderColor: colors.border }]}>
                <Text style={{ fontSize: 12, color: colors.textPrimary }}>{fr ? "Retirer" : "Remove"}</Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>
      <Pressable onPress={() => router.push("/premium" as any)} style={[s.bouton, { backgroundColor: colors.textPrimary }]}><Text style={{ color: colors.background, fontWeight: "600" }}>{fr ? "Voir les forfaits" : "See plans"}</Text></Pressable>
      <Pressable onPress={async () => { await supabase.auth.signOut(); router.replace("/"); }} style={[s.bouton, { borderWidth: 1, borderColor: colors.border }]}><Text style={{ color: colors.textPrimary }}>{fr ? "Se déconnecter" : "Sign out"}</Text></Pressable>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 70 },
  pastille: { width: 56, height: 56, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  carte: { marginTop: 18, borderRadius: 14, borderWidth: 1, overflow: "hidden" },
  ligne: { flexDirection: "row", alignItems: "center", padding: 14, gap: 10 },
  retirer: { borderWidth: 1, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12 },
  bouton: { marginTop: 12, borderRadius: 14, padding: 14, alignItems: "center" },
});
