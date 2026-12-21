import { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Text, TextInput } from "@/components/Texte";
import { PressableAnime } from "@/components/anim";
import { useClavier } from "@/components/BarreFixe";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { database } from "@/lib/database";
import { enregistrerMouvementStock } from "@/lib/stock/mouvements";
import { obtenirUserId } from "@/lib/auth/userCache";
import { signalerModificationDonnees } from "@/lib/dataVersion";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";

type Ligne = { id: string; nom: string; achat: string; seuil: string; stock: string; stockInitial: number };

const nombre = (s: string): number | null => {
  const n = parseFloat(String(s).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

/**
 * Proposé après l'ajout automatique de produits (voix / scan) :
 * l'utilisateur complète le prix d'achat, le stock et le seuil d'alerte,
 * ce qui permet à l'application de calculer les bénéfices et d'envoyer les alertes.
 */
export function CompleterProduits({
  visible,
  produits,
  onFin,
}: {
  visible: boolean;
  produits: { id: string; nom: string }[];
  onFin: () => void;
}) {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const fr = langue === "fr";
  const clavier = useClavier();
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [enCours, setEnCours] = useState(false);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    if (!visible) return;
    (async () => {
      const res: Ligne[] = [];
      for (const p of produits) {
        try {
          const prod: any = await database.get("produits").find(p.id);
          res.push({
            id: p.id,
            nom: prod.nom,
            achat: prod.prixAchat ? String(prod.prixAchat) : "",
            seuil: String(prod.seuilAlerte ?? 5),
            stock: String(prod.quantiteStock ?? 0),
            stockInitial: prod.quantiteStock ?? 0,
          });
        } catch {}
      }
      setLignes(res);
    })();
  }, [visible]);

  function maj(id: string, patch: Partial<Ligne>) {
    setLignes((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  async function enregistrer() {
    setEnCours(true);
    try {
      const userId = await obtenirUserId();
      for (const l of lignes) {
        const achat = nombre(l.achat);
        const seuil = nombre(l.seuil);
        const stock = nombre(l.stock);
        const prod: any = await database.get("produits").find(l.id);
        await database.write(async () => {
          await prod.update((p: any) => {
            if (achat != null && achat > 0) p.prixAchat = achat;
            if (seuil != null && seuil >= 0) p.seuilAlerte = seuil;
            p.synchronise = false;
          });
        });
        if (userId && stock != null && stock >= 0 && stock !== l.stockInitial) {
          await enregistrerMouvementStock({
            userId,
            produitId: l.id,
            type: "ajustement",
            quantite: stock - l.stockInitial,
            raison: fr ? "Complété après ajout automatique" : "Completed after automatic add",
          });
        }
      }
      signalerModificationDonnees();
      synchroniserPourUtilisateurCourant().catch(() => {});
    } catch {}
    setEnCours(false);
    onFin();
  }

  const champ = [s.champ, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }];

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onFin}>
      <View style={[s.fond, { backgroundColor: colors.overlay, paddingBottom: 16 + clavier.h }]}>
        <View style={[s.carte, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[s.rond, { backgroundColor: colors.accentBg }]}>
            <Feather name="package" size={24} color={colors.accent} />
          </View>
          <Text style={[s.titre, { color: colors.textPrimary }]}>
            {produits.length > 1
              ? fr ? `${produits.length} produits ajoutés au stock` : `${produits.length} products added to stock`
              : fr ? "Produit ajouté au stock" : "Product added to stock"}
          </Text>
          <Text style={[s.texte, { color: colors.textSecondary }]}>
            {fr
              ? "Indiquez le prix d'achat et le seuil d'alerte pour calculer vos bénéfices et être prévenu avant la rupture."
              : "Enter the purchase price and the alert threshold so profits are calculated and you are warned before running out."}
          </Text>

          <ScrollView ref={scroll} style={{ alignSelf: "stretch", maxHeight: 330 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {lignes.map((l) => (
              <View key={l.id} style={[s.bloc, { borderColor: colors.border }]}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: "800", marginBottom: 8 }}>{l.nom}</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1.3 }}>
                    <Text style={s.lib}>{fr ? "Prix d'achat" : "Purchase price"}</Text>
                    <TextInput value={l.achat} onChangeText={(v) => maj(l.id, { achat: v })} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.textMuted} selectTextOnFocus style={champ} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.lib}>{fr ? "En stock" : "In stock"}</Text>
                    <TextInput value={l.stock} onChangeText={(v) => maj(l.id, { stock: v })} keyboardType="decimal-pad" selectTextOnFocus style={[...champ, { textAlign: "center" }]} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.lib}>{fr ? "Seuil" : "Threshold"}</Text>
                    <TextInput value={l.seuil} onChangeText={(v) => maj(l.id, { seuil: v })} keyboardType="decimal-pad" selectTextOnFocus style={[...champ, { textAlign: "center" }]} />
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>

          <View style={{ flexDirection: "row", gap: 10, alignSelf: "stretch", marginTop: 12 }}>
            <Pressable onPress={onFin} style={[s.bouton, { flex: 1, borderColor: colors.border, borderWidth: 1 }]}>
              <Text style={{ color: colors.textPrimary, fontSize: 14.5, fontWeight: "800" }}>{fr ? "Plus tard" : "Later"}</Text>
            </Pressable>
            <PressableAnime onPress={enregistrer} disabled={enCours} style={[s.bouton, { flex: 1.4, backgroundColor: colors.accent, opacity: enCours ? 0.6 : 1 }]}>
              <Text style={{ color: "#fff", fontSize: 14.5, fontWeight: "800" }}>{enCours ? "…" : fr ? "Enregistrer" : "Save"}</Text>
            </PressableAnime>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  fond: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  carte: { width: "100%", maxWidth: 420, borderRadius: 24, borderWidth: 1, padding: 20, alignItems: "center", gap: 8 },
  rond: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  titre: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  texte: { fontSize: 13.5, lineHeight: 19, textAlign: "center", marginBottom: 6 },
  bloc: { borderTopWidth: StyleSheet.hairlineWidth * 2, paddingVertical: 12 },
  lib: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.3, textTransform: "uppercase", color: "#8A9A95", marginBottom: 4 },
  champ: { height: 42, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, fontSize: 14.5 },
  bouton: { minHeight: 46, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
