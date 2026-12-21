import { useState } from "react";
import { View, ScrollView, Pressable, Linking, ActivityIndicator, Image } from "react-native";
import { Text } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { Q } from "@nozbe/watermelondb";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useLangue } from "@/lib/i18n";
import { useCurrency } from "@/lib/currency/CurrencyProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { database } from "@/lib/database";
import { obtenirUserId } from "@/lib/auth/userCache";
import { supprimerEnregistrement } from "@/lib/database/supprimer";
import { signalerModificationDonnees } from "@/lib/dataVersion";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";
import { useRechargerSiModifie } from "@/lib/useRechargerSiModifie";
import { imageDuProduit } from "@/lib/stock/imageProduit";
import { Alert } from "@/lib/dialogue";
import { EnteteEcran } from "@/components/UI";
import { AvatarNom } from "@/components/AvatarNom";
import { ImageCachee } from "@/components/ImageCachee";
import { BlocDetail, BoutonSupprimer, HeroDetail, LigneDetail } from "@/components/Detail";

type ProduitRecu = { id: string | null; nom: string; quantite: number; image: string | null };
type Achat = {
  montant: number;
  date: Date;
  source: string;
  fournisseur: string | null;
  telephone: string | null;
  description: string | null;
  factureUrl: string | null;
  aCredit: boolean;
  echeance: string | null;
  resteDu: number | null;
  produits: ProduitRecu[];
  champs: Record<string, string>;
};

export default function DetailAchat() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const fr = langue === "fr";
  const { formater } = useCurrency();
  const { showToast } = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [achat, setAchat] = useState<Achat | null>(null);
  const [chargement, setChargement] = useState(true);

  useRechargerSiModifie(charger, [id]);

  async function charger() {
    try {
      const userId = await obtenirUserId();
      const a: any = await database.get("achats").find(String(id));
      let supp: any = {};
      try { supp = JSON.parse(a.donneesSupplementairesJson || "{}"); } catch {}

      const demandes: { id: string | null; nom: string; quantite: number }[] = [];
      if (Array.isArray(supp.lignes)) {
        for (const l of supp.lignes) demandes.push({ id: l.produit_id ?? null, nom: l.produit_nom ?? "", quantite: Number(l.quantite) || 0 });
      } else if (supp.produit_id || supp.produit_nom) {
        demandes.push({ id: supp.produit_id ?? null, nom: supp.produit_nom ?? "", quantite: Number(supp.quantite_recue) || 0 });
      }
      const produits: ProduitRecu[] = [];
      for (const d of demandes) {
        let nom = d.nom;
        let image: string | null = null;
        if (d.id) {
          try {
            const p: any = await database.get("produits").find(d.id);
            nom = p.nom ?? nom;
            image = imageDuProduit(p);
          } catch {}
        }
        produits.push({ id: d.id, nom: nom || "—", quantite: d.quantite, image });
      }

      let aCredit = !!supp.a_credit;
      let resteDu: number | null = supp.reste_du ?? null;
      let echeance: string | null = supp.echeance ?? null;
      let telephone: string | null = supp.fournisseur_telephone ?? null;
      if (userId && a.fournisseurNom) {
        if (!aCredit || resteDu == null) {
          const dettes = (await database.get("creances_dettes").query(Q.where("user_id", userId), Q.where("type", "dette")).fetch()) as any[];
          const lien = dettes.find((c) => (c.personneNom ?? "").trim().toLowerCase() === a.fournisseurNom.trim().toLowerCase() && Math.abs(c.creeLe.getTime() - a.creeLe.getTime()) < 60000);
          if (lien) {
            aCredit = true;
            resteDu = lien.montantRestant;
            echeance = echeance ?? lien.dateEcheance ?? null;
          }
        }
        if (!telephone) {
          const fournisseurs = (await database.get("fournisseurs").query(Q.where("user_id", userId)).fetch()) as any[];
          const f = fournisseurs.find((x) => (x.nom ?? "").trim().toLowerCase() === a.fournisseurNom.trim().toLowerCase());
          telephone = f?.telephone ?? null;
        }
      }

      setAchat({
        montant: a.montant,
        date: a.creeLe,
        source: a.source,
        fournisseur: a.fournisseurNom ?? null,
        telephone,
        description: a.description ?? null,
        factureUrl: a.factureImageUrl ?? null,
        aCredit,
        echeance,
        resteDu,
        produits,
        champs: supp.champs ?? {},
      });
    } catch {
      setAchat(null);
    }
    setChargement(false);
  }

  function supprimer() {
    Alert.alert(
      fr ? "Supprimer cet achat ?" : "Delete this purchase?",
      fr ? "L'achat sera retiré de la liste. Le stock déjà mis à jour ne change pas." : "The purchase will be removed from the list. Stock already updated is not changed.",
      [
        { text: fr ? "Annuler" : "Cancel", style: "cancel" },
        {
          text: fr ? "Supprimer" : "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const a: any = await database.get("achats").find(String(id));
              await database.write(async () => { await supprimerEnregistrement("achats", a); });
              signalerModificationDonnees();
              synchroniserPourUtilisateurCourant().catch(() => {});
              showToast(fr ? "Achat supprimé" : "Purchase deleted", "success");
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

  const libSource = (s: string) => (s === "vocal" ? (fr ? "Voix" : "Voice") : s === "scan_facture" ? "Scan" : fr ? "Saisie manuelle" : "Manual entry");
  const dateTxt = (d: Date) => d.toLocaleDateString(fr ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: 14, paddingTop: 50 }}>
      <EnteteEcran titre={fr ? "Détail de l'achat" : "Purchase details"} onRetour={() => router.back()} />
      {chargement ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : !achat ? (
        <Text style={{ color: colors.textMuted, textAlign: "center", marginTop: 40 }}>{fr ? "Achat introuvable." : "Purchase not found."}</Text>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 50 }}>
          <HeroDetail
            couleurs={[colors.accentClair, colors.accent]}
            icone="shopping-cart"
            etiquette={fr ? "Montant de l'achat" : "Purchase amount"}
            valeur={formater(achat.montant)}
            sousTitre={dateTxt(achat.date)}
            pastilles={[libSource(achat.source), achat.aCredit ? (fr ? "À crédit" : "On credit") : fr ? "Payé" : "Paid"]}
          />

          {achat.fournisseur ? (
            <BlocDetail titre={fr ? "Fournisseur" : "Supplier"}>
              <Pressable onPress={() => router.push(`/fournisseurs/${encodeURIComponent(achat.fournisseur!)}` as any)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 }}>
                <AvatarNom nom={achat.fournisseur} taille={44} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "800" }}>{achat.fournisseur}</Text>
                  {achat.telephone ? <Text style={{ color: colors.textMuted, fontSize: 12.5, marginTop: 2 }}>{achat.telephone}</Text> : null}
                </View>
                {achat.telephone ? (
                  <Pressable onPress={() => Linking.openURL(`tel:${achat.telephone}`)} hitSlop={8} style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" }}>
                    <Feather name="phone" size={16} color={colors.accent} />
                  </Pressable>
                ) : null}
                <Feather name="chevron-right" size={18} color={colors.textMuted} />
              </Pressable>
            </BlocDetail>
          ) : null}

          {achat.produits.length > 0 && (
            <BlocDetail titre={fr ? "Produits reçus" : "Products received"}>
              {achat.produits.map((p, i) => (
                <Pressable
                  key={i}
                  disabled={!p.id}
                  onPress={() => router.push(`/produit/${p.id}` as any)}
                  style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: i < achat.produits.length - 1 ? 1 : 0, borderBottomColor: colors.border }}
                >
                  <View style={{ width: 48, height: 48, borderRadius: 12, overflow: "hidden", backgroundColor: colors.accentBg, alignItems: "center", justifyContent: "center" }}>
                    {p.image ? <ImageCachee uri={p.image} style={{ width: 48, height: 48 }} resizeMode="cover" /> : <Feather name="package" size={20} color={colors.accent} />}
                  </View>
                  <Text numberOfLines={2} style={{ flex: 1, color: colors.textPrimary, fontSize: 14.5, fontWeight: "700" }}>{p.nom}</Text>
                  {p.quantite > 0 ? <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "800" }}>× {p.quantite}</Text> : null}
                </Pressable>
              ))}
            </BlocDetail>
          )}

          <BlocDetail titre={fr ? "Paiement" : "Payment"}>
            <LigneDetail icone="credit-card" libelle={fr ? "Mode" : "Method"} valeur={achat.aCredit ? (fr ? "À crédit (dette fournisseur)" : "On credit (supplier debt)") : fr ? "Payé comptant" : "Paid in full"} dernier={!achat.aCredit} />
            {achat.aCredit && achat.resteDu != null ? <LigneDetail icone="alert-circle" libelle={fr ? "Reste à payer" : "Remaining"} valeur={formater(achat.resteDu)} danger dernier={!achat.echeance} /> : null}
            {achat.aCredit && achat.echeance ? <LigneDetail icone="calendar" libelle={fr ? "Échéance" : "Due date"} valeur={achat.echeance} dernier /> : null}
          </BlocDetail>

          {(achat.description || Object.keys(achat.champs).length > 0) && (
            <BlocDetail titre={fr ? "Informations" : "Information"}>
              {achat.description ? <LigneDetail icone="file-text" libelle={fr ? "Description" : "Description"} valeur={achat.description} dernier={Object.keys(achat.champs).length === 0} /> : null}
              {Object.entries(achat.champs).map(([n, v], i, arr) => (
                <LigneDetail key={n} icone="tag" libelle={n} valeur={String(v)} dernier={i === arr.length - 1} />
              ))}
            </BlocDetail>
          )}

          {achat.factureUrl ? (
            <BlocDetail titre={fr ? "Facture" : "Invoice"}>
              <View style={{ paddingVertical: 12 }}>
                <ImageCachee uri={achat.factureUrl} style={{ width: "100%", height: 260, borderRadius: 12 }} resizeMode="contain" />
              </View>
            </BlocDetail>
          ) : null}

          <BoutonSupprimer libelle={fr ? "Supprimer cet achat" : "Delete this purchase"} onPress={supprimer} />
        </ScrollView>
      )}
    </View>
  );
}
