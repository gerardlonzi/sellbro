import { useState } from "react";
import { View, ScrollView, Pressable, ActivityIndicator } from "react-native";
import { Text } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue, t } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { database } from "@/lib/database";
import { supprimerEnregistrement } from "@/lib/database/supprimer";
import { signalerModificationDonnees } from "@/lib/dataVersion";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";
import { useRechargerSiModifie } from "@/lib/useRechargerSiModifie";
import { imageDuProduit } from "@/lib/stock/imageProduit";
import { libelleCategorieDepense } from "@/lib/depenses/categories";
import { Alert } from "@/lib/dialogue";
import { EnteteEcran } from "@/components/UI";
import { ImageCachee } from "@/components/ImageCachee";
import { BlocDetail, BoutonSupprimer, HeroDetail, LigneDetail } from "@/components/Detail";

type Depense = {
  categorie: string;
  description: string | null;
  montant: number;
  date: Date;
  modePaiement: string | null;
  reference: string | null;
  recurrence: string | null;
  fournisseur: string | null;
  produit: { id: string | null; nom: string; image: string | null } | null;
  champs: Record<string, string>;
};

function iconeCategorie(c: string): keyof typeof Feather.glyphMap {
  const k = c.toLowerCase();
  if (k.includes("loyer") || k.includes("rent")) return "home";
  if (k.includes("transport")) return "truck";
  if (k.includes("salaire") || k.includes("salary") || k.includes("wage")) return "users";
  if (k.includes("elec") || k.includes("eau") || k.includes("water") || k.includes("util")) return "zap";
  if (k.includes("market") || k.includes("pub")) return "volume-2";
  return "credit-card";
}

export default function DetailDepense() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const fr = langue === "fr";
  const { formater } = useCurrency();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [dep, setDep] = useState<Depense | null>(null);
  const [chargement, setChargement] = useState(true);

  useRechargerSiModifie(charger, [id]);

  async function charger() {
    try {
      const d: any = await database.get("depenses").find(String(id));
      let supp: any = {};
      try { supp = JSON.parse(d.donneesSupplementairesJson || "{}"); } catch {}
      let produit: Depense["produit"] = null;
      if (supp.produit_id || supp.produit_nom) {
        let nom = supp.produit_nom ?? "";
        let image: string | null = null;
        if (supp.produit_id) {
          try {
            const p: any = await database.get("produits").find(supp.produit_id);
            nom = p.nom ?? nom;
            image = imageDuProduit(p);
          } catch {}
        }
        produit = { id: supp.produit_id ?? null, nom: nom || "—", image };
      }
      setDep({
        categorie: d.categorie,
        description: d.description ?? null,
        montant: d.montant,
        date: d.creeLe,
        modePaiement: supp.mode_paiement ?? null,
        reference: supp.reference ?? null,
        recurrence: supp.recurrence ?? null,
        fournisseur: supp.fournisseur_nom ?? null,
        produit,
        champs: supp.champs ?? {},
      });
    } catch {
      setDep(null);
    }
    setChargement(false);
  }

  function supprimer() {
    Alert.alert(
      fr ? "Supprimer cette dépense ?" : "Delete this expense?",
      fr ? "Elle sera retirée de vos dépenses et de vos bénéfices." : "It will be removed from your expenses and profits.",
      [
        { text: fr ? "Annuler" : "Cancel", style: "cancel" },
        {
          text: fr ? "Supprimer" : "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const d: any = await database.get("depenses").find(String(id));
              await database.write(async () => { await supprimerEnregistrement("depenses", d); });
              signalerModificationDonnees();
              synchroniserPourUtilisateurCourant().catch(() => {});
              showToast(fr ? "Dépense supprimée" : "Expense deleted", "success");
              router.back();
            } catch {
              showToast(fr ? "Impossible de supprimer" : "Could not delete", "error");
            }
          },
        },
      ],
      { teinte: "danger" }
    );
  }

  const libPaiement = (m: string) =>
    t((m === "cash" ? "vente_paiement_cash" : m === "momo" ? "vente_paiement_momo" : m === "credit" ? "vente_paiement_credit" : "depense_paiement_banque") as any, langue) as string;
  const dateTxt = (d: Date) => d.toLocaleDateString(fr ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 14, paddingTop: 50 }}>
      <EnteteEcran titre={fr ? "Détail de la dépense" : "Expense details"} onRetour={() => router.back()} />
      {chargement ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : !dep ? (
        <Text style={{ color: colors.textMuted, textAlign: "center", marginTop: 40 }}>{fr ? "Dépense introuvable." : "Expense not found."}</Text>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 50 }}>
          <HeroDetail
            couleurs={["#F2776B", "#D64545"]}
            icone={iconeCategorie(dep.categorie)}
            etiquette={libelleCategorieDepense(dep.categorie, langue)}
            valeur={`-${formater(dep.montant)}`}
            sousTitre={dateTxt(dep.date)}
            pastilles={dep.recurrence ? [t((dep.recurrence === "hebdo" ? "depense_rec_hebdo" : "depense_rec_mensuelle") as any, langue) as string] : undefined}
          />

          {dep.produit ? (
            <BlocDetail titre={fr ? "Produit concerné" : "Related product"}>
              <Pressable disabled={!dep.produit.id} onPress={() => router.push(`/produit/${dep.produit!.id}` as any)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                <View style={{ width: 64, height: 64, borderRadius: 14, overflow: "hidden", backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" }}>
                  {dep.produit.image ? <ImageCachee uri={dep.produit.image} style={{ width: 64, height: 64 }} resizeMode="cover" /> : <Feather name="package" size={26} color={colors.accent} />}
                </View>
                <Text numberOfLines={2} style={{ flex: 1, color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{dep.produit.nom}</Text>
                {dep.produit.id ? <Feather name="chevron-right" size={18} color={colors.textMuted} /> : null}
              </Pressable>
            </BlocDetail>
          ) : null}

          <BlocDetail titre={fr ? "Détails" : "Details"}>
            <LigneDetail icone="tag" libelle={fr ? "Catégorie" : "Category"} valeur={libelleCategorieDepense(dep.categorie, langue)} />
            {dep.description ? <LigneDetail icone="file-text" libelle="Description" valeur={dep.description} /> : null}
            {dep.modePaiement ? <LigneDetail icone="credit-card" libelle={fr ? "Mode de paiement" : "Payment method"} valeur={libPaiement(dep.modePaiement)} /> : null}
            {dep.reference ? <LigneDetail icone="hash" libelle={fr ? "Référence" : "Reference"} valeur={dep.reference} /> : null}
            <LigneDetail icone="repeat" libelle={t("depense_recurrence" as any, langue) as string} valeur={t((dep.recurrence === "hebdo" ? "depense_rec_hebdo" : dep.recurrence === "mensuelle" ? "depense_rec_mensuelle" : "depense_rec_aucune") as any, langue) as string} />
            {dep.fournisseur ? (
              <LigneDetail icone="truck" libelle={fr ? "Fournisseur" : "Supplier"} valeur={dep.fournisseur} onPress={() => router.push(`/fournisseurs/${encodeURIComponent(dep.fournisseur!)}` as any)} />
            ) : null}
            <LigneDetail icone="calendar" libelle="Date" valeur={dateTxt(dep.date)} dernier />
          </BlocDetail>

          {Object.keys(dep.champs).length > 0 && (
            <BlocDetail titre={t("champs_personnalises" as any, langue) as string}>
              {Object.entries(dep.champs).map(([n, v], i, arr) => (
                <LigneDetail key={n} icone="edit-3" libelle={n} valeur={String(v)} dernier={i === arr.length - 1} />
              ))}
            </BlocDetail>
          )}

          <BoutonSupprimer libelle={fr ? "Supprimer cette dépense" : "Delete this expense"} onPress={supprimer} />
        </ScrollView>
      )}
    </View>
  );
}
