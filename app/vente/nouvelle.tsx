import { BarreFixe } from "@/components/BarreFixe";
import { sauverPreference } from "@/lib/preferences/prefs";
import { useState, useRef, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { View, Pressable, ScrollView, StyleSheet, Modal, Linking, KeyboardAvoidingView, Platform } from "react-native";
import { Text, TextInput } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { ouvrirOutilIA } from "@/lib/ia/ouvrirOutilIA";
import { IconeIA } from "@/components/IconeIA";
import { useAccesIA } from "@/lib/ia/useAccesIA";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useLangue, t } from "@/lib/i18n";
import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { AvatarNom } from "@/components/AvatarNom";
import { creerVente } from "@/lib/ventes/creerVente";
import { obtenirUserId } from "@/lib/auth/userCache";
import { creerFactureDepuisVentes } from "@/lib/factures/creerFacture";
import DateTimePicker from "@react-native-community/datetimepicker";
import { peutEcrire } from "@/lib/trial/gate";
import { afficherPaywall } from "@/lib/trial/paywall";
import { formaterDateSeule } from "@/lib/formatDate";
import { genererRecuPdf, obtenirInfosBoutique } from "@/lib/export/genererPdf";
import { envoyerSurWhatsapp, texteRecu } from "@/lib/whatsapp/envoyer";
import { lireDetail, disponibleDetail, type InfoDetail } from "@/lib/produits/detail";
import { MenuContextuel } from "@/components/MenuContextuel";
import { ApercuRecu } from "@/components/ApercuRecu";
import { versionDonnees } from "@/lib/dataVersion";
import { usePays } from "@/lib/pays/PaysProvider";
import { validerTelephone } from "@/lib/pays/validation";
import { useCurrency } from "@/lib/currency/CurrencyProvider";

type ModeAffichageSelecteur = "grille" | "liste";
const CLE_MODE_SELECTEUR = "vente_mode_affichage";

type Produit = { id: string; nom: string; prixVente: number; quantiteStock: number; imageUri: string | null; detail?: InfoDetail | null };
type LigneVente = { produitId: string | null; nom: string; quantite: number; prixUnitaire: number; imageUri: string | null; detail?: InfoDetail | null; unite?: "lot" | "detail"; prixLot?: number };
type Client = { nom: string; telephone: string | null };

export default function NouvelleVente() {
  const { produits: produitsPreselection } = useLocalSearchParams<{ produits?: string }>();
  const { accesScan, accesVocal } = useAccesIA();
  const { colors } = useTheme();
  const { langue } = useLangue();
  const { showToast } = useToast();
  const { pays } = usePays();
  const { formater } = useCurrency();
  const [panier, setPanier] = useState<LigneVente[]>([]);
  const [client, setClient] = useState("");
  const [clientTelephone, setClientTelephone] = useState("");
  const [modePaiement, setModePaiement] = useState<"cash" | "momo" | "credit">("cash");
  const [dateEcheance, setDateEcheance] = useState("");
  const [afficherDateEcheance, setAfficherDateEcheance] = useState(false);
  const [chargement, setChargement] = useState(false);
  const [selecteurProduitOuvert, setSelecteurProduitOuvert] = useState(false);
  const [selecteurClientOuvert, setSelecteurClientOuvert] = useState(false);
  const [produits, setProduits] = useState<Produit[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [selectionProduits, setSelectionProduits] = useState<Set<string>>(new Set());
  const [scannerOuvert, setScannerOuvert] = useState(false);
  const [verrouilleScan, setVerrouilleScan] = useState(false);
  const [resultatScan, setResultatScan] = useState<{ type: "trouve"; produit: Produit & { reference: string } } | { type: "introuvable"; reference: string } | null>(null);
  const [catalogue, setCatalogue] = useState<(Produit & { reference: string | null })[]>([]);
  const [quantitesBrouillon, setQuantitesBrouillon] = useState<Record<number, string>>({});
  const [rechercheProduit, setRechercheProduit] = useState("");
  const [modeAffichageSelecteur, setModeAffichageSelecteur] = useState<ModeAffichageSelecteur>("grille");

  useEffect(() => {
    AsyncStorage.getItem(CLE_MODE_SELECTEUR).then((sauvegarde) => {
      if (sauvegarde === "grille" || sauvegarde === "liste") setModeAffichageSelecteur(sauvegarde);
    });
  }, []);

  function basculerModeSelecteur() {
    setModeAffichageSelecteur((actuel) => {
      const prochain = actuel === "grille" ? "liste" : "grille";
      sauverPreference(CLE_MODE_SELECTEUR, prochain).catch(() => {});
      return prochain;
    });
  }

  const [modalRecuOuvert, setModalRecuOuvert] = useState(false);
  const [recuNom, setRecuNom] = useState("");
  const [recuTelephone, setRecuTelephone] = useState("");
  const [apercuRecu, setApercuRecu] = useState(false);
  const [nomBoutique, setNomBoutique] = useState<string | null>(null);
  useEffect(() => { obtenirInfosBoutique().then((i) => setNomBoutique(i.nom)).catch(() => {}); }, []);
  const [recuPanier, setRecuPanier] = useState<{ nom: string; quantite: number; prixUnitaire: number }[]>([]);
  const [recuTotal, setRecuTotal] = useState(0);
  const [permissionCamera, demanderPermissionCamera] = useCameraPermissions();

  function imageDeProduit(p: any): string | null {
    const supp = p.champsSupplementaires ?? {};
    if (supp.images) {
      try { return JSON.parse(supp.images)[0] ?? null; } catch { return null; }
    }
    return supp.image_uri ?? null;
  }

  const versionProduits = useRef<number | null>(null);

  // Produits cochés dans le Stock → « Créer une vente » : ils arrivent directement dans le panier.
  useEffect(() => {
    if (!produitsPreselection) return;
    (async () => {
      const ids = String(produitsPreselection).split(",").filter(Boolean);
      const userId = await obtenirUserId();
      if (!userId || ids.length === 0) return;
      const res = (await database.get("produits").query(Q.where("user_id", userId), Q.where("id", Q.oneOf(ids))).fetch()) as any[];
      setPanier(res.map((p) => ({ produitId: p.id, nom: p.nom, quantite: 1, prixUnitaire: p.prixVente, prixLot: p.prixVente, unite: "lot" as const, imageUri: imageDeProduit(p), detail: lireDetail(p.champsSupplementaires, p.prixVente) })));
      setProduits(res.map((p) => ({ id: p.id, nom: p.nom, prixVente: p.prixVente, quantiteStock: p.quantiteStock, imageUri: imageDeProduit(p), detail: lireDetail(p.champsSupplementaires, p.prixVente) })));
    })().catch(() => {});
  }, [produitsPreselection]);

  async function ouvrirSelecteurProduit() {
    setSelectionProduits(new Set());
    setRechercheProduit("");
    setSelecteurProduitOuvert(true);

    if (versionProduits.current !== null && versionDonnees() === versionProduits.current) return;
    versionProduits.current = versionDonnees();

    const userId = await obtenirUserId();
    if (!userId) return;
    const resultats = await database.get("produits").query(Q.where("user_id", userId)).fetch();
    setProduits((resultats as any[]).map((p) => ({ id: p.id, nom: p.nom, prixVente: p.prixVente, quantiteStock: p.quantiteStock, imageUri: imageDeProduit(p), detail: lireDetail(p.champsSupplementaires, p.prixVente) })));
  }

  function ajouterAuPanier(p: Produit) {
    setPanier((actuel) => {
      const existant = actuel.find((l) => l.produitId === p.id);
      if (existant) {
        return actuel.map((l) => (l.produitId === p.id ? { ...l, quantite: l.quantite + 1 } : l));
      }
      return [...actuel, { produitId: p.id, nom: p.nom, quantite: 1, prixUnitaire: p.prixVente, prixLot: p.prixVente, unite: "lot", imageUri: p.imageUri, detail: p.detail ?? null }];
    });
  }

  function basculerSelectionProduit(id: string) {
    setSelectionProduits((actuel) => {
      const copie = new Set(actuel);
      if (copie.has(id)) copie.delete(id);
      else copie.add(id);
      return copie;
    });
  }

  function confirmerSelection() {
    produits.filter((p) => selectionProduits.has(p.id)).forEach((p) => ajouterAuPanier(p));
    setSelectionProduits(new Set());
    setSelecteurProduitOuvert(false);
  }

  async function ouvrirScanner() {
    const userId = await obtenirUserId();
    if (!userId) return;
    const resultats = await database.get("produits").query(Q.where("user_id", userId)).fetch();
    setCatalogue((resultats as any[]).map((p) => ({
      id: p.id, nom: p.nom, prixVente: p.prixVente, quantiteStock: p.quantiteStock,
      reference: p.champsSupplementaires?.reference ?? null,
      imageUri: imageDeProduit(p), detail: lireDetail(p.champsSupplementaires, p.prixVente),
    })));
    setScannerOuvert(true);
  }

  function surBarcodeScanne({ data }: { data: string }) {
    if (verrouilleScan || resultatScan) return;
    setVerrouilleScan(true);
    const produit = catalogue.find((p) => p.reference === data);
    if (produit) setResultatScan({ type: "trouve", produit: produit as Produit & { reference: string } });
    else setResultatScan({ type: "introuvable", reference: data });
  }

  function ajouterResultatAuPanier() {
    if (resultatScan?.type === "trouve") ajouterAuPanier(resultatScan.produit);
    setResultatScan(null);
    setVerrouilleScan(false);
  }

  function reanalyser() {
    setResultatScan(null);
    setVerrouilleScan(false);
  }

  function quitterScanner() {
    setScannerOuvert(false);
    setResultatScan(null);
    setVerrouilleScan(false);
  }

  function changerUnite(index: number, unite: "lot" | "detail") {
    setPanier((actuel) => actuel.map((l, i) => i !== index || !l.detail ? l : { ...l, unite, quantite: 1, prixUnitaire: unite === "detail" ? l.detail.prixDetail : (l.prixLot ?? l.prixUnitaire) }));
  }

  function modifierQuantite(index: number, delta: number) {
    const ligne = panier[index];
    if (delta < 0 && ligne.quantite <= 1) {
      showToast(t("vente_quantite_minimum", langue), "error");
      return;
    }
    if (delta > 0 && ligne.produitId) {
      const produit = produits.find((p) => p.id === ligne.produitId);
      const dispo = produit ? (ligne.unite === "detail" && ligne.detail ? disponibleDetail(ligne.detail, produit.quantiteStock) : produit.quantiteStock) : Infinity;
      if (produit && ligne.quantite >= dispo) {
        showToast(t("vente_rupture_stock", langue), "error");
        return;
      }
    }
    setPanier((actuel) => actuel.map((l, i) => (i === index ? { ...l, quantite: Math.max(1, l.quantite + delta) } : l)));
  }

  function modifierQuantiteManuelle(index: number, valeur: string) {
    setQuantitesBrouillon((prev) => ({ ...prev, [index]: valeur }));
    if (valeur.trim() !== "") {
      const n = parseInt(valeur, 10);
      if (!isNaN(n) && n < 1) showToast(t("vente_quantite_minimum", langue), "error");
    }
  }

  function validerQuantiteManuelle(index: number) {
    const brouillon = quantitesBrouillon[index];
    setQuantitesBrouillon((prev) => {
      const copie = { ...prev };
      delete copie[index];
      return copie;
    });
    if (brouillon == null) return;
    const n = parseInt(brouillon, 10);
    if (isNaN(n)) return;
    if (n < 1) {
      showToast(t("vente_quantite_minimum", langue), "error");
      return;
    }
    setPanier((actuel) => actuel.map((l, i) => (i === index ? { ...l, quantite: n } : l)));
  }

  function retirerDuPanier(index: number) {
    setPanier((actuel) => actuel.filter((_, i) => i !== index));
  }

  async function ouvrirSelecteurClient() {
    const userId = await obtenirUserId();
    if (!userId) return;
    const ventes = await database.get("ventes").query(Q.where("user_id", userId)).fetch();
    const nomsVus = new Map<string, Client>();
    (ventes as any[]).forEach((v) => {
      if (v.clientNom && !nomsVus.has(v.clientNom)) nomsVus.set(v.clientNom, { nom: v.clientNom, telephone: v.clientTelephone });
    });
    setClients(Array.from(nomsVus.values()));
    setSelecteurClientOuvert(true);
  }

  function importerClient(c: Client) {
    setClient(c.nom);
    setClientTelephone(c.telephone ?? "");
    setSelecteurClientOuvert(false);
  }

  const total = panier.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0);
  const [tvaActive, setTvaActive] = useState(false);
  const TAUX_TVA = 19.25;
  const montantTva = tvaActive ? Math.round((total * TAUX_TVA) / 100) : 0;
  const totalTTC = total + montantTva;

  // Vente à perte : prix de vente inférieur au prix d'achat → avertissement en rouge (la vente reste possible).
  const [prixAchats, setPrixAchats] = useState<Record<string, number>>({});
  const idsPanier = panier.map((l) => l.produitId).filter(Boolean).join(",");
  useEffect(() => {
    const ids = idsPanier.split(",").filter(Boolean);
    if (ids.length === 0) return;
    database.get("produits").query(Q.where("id", Q.oneOf(ids))).fetch().then((res) => {
      const m: Record<string, number> = {};
      for (const p of res as any[]) if (p.prixAchat != null && p.prixAchat > 0) m[p.id] = p.prixAchat;
      setPrixAchats(m);
    }).catch(() => {});
  }, [idsPanier]);
  const pertes = panier.filter((l) => l.produitId && prixAchats[l.produitId] != null && l.prixUnitaire < prixAchats[l.produitId]);
  const perteTotale = pertes.reduce((somme, l) => somme + l.quantite * (prixAchats[l.produitId as string] - l.prixUnitaire), 0);

  // ── Ventes en attente : le client revient, on reprend là où on s'est arrêté ──
  const [enAttente, setEnAttente] = useState<{ id: string; panier: LigneVente[]; client: string; telephone: string; date: number }[]>([]);
  useEffect(() => { AsyncStorage.getItem("ventes_en_attente").then((v) => { if (v) setEnAttente(JSON.parse(v)); }).catch(() => {}); }, []);
  async function memoriserAttente(liste: typeof enAttente) { setEnAttente(liste); await AsyncStorage.setItem("ventes_en_attente", JSON.stringify(liste)).catch(() => {}); }
  async function mettreEnAttente() {
    if (panier.length === 0) { showToast(t("vente_panier_vide", langue), "error"); return; }
    await memoriserAttente([{ id: String(Date.now()), panier, client, telephone: clientTelephone, date: Date.now() }, ...enAttente]);
    showToast(langue === "fr" ? "Vente mise en attente" : "Sale put on hold", "success");
    setPanier([]); setClient(""); setClientTelephone("");
  }
  async function reprendreAttente(id: string) {
    const v = enAttente.find((x) => x.id === id); if (!v) return;
    setPanier(v.panier); setClient(v.client); setClientTelephone(v.telephone);
    await memoriserAttente(enAttente.filter((x) => x.id !== id));
  }

  async function sauvegarder(genererFacture = false) {
    if (chargement) return;
    if (!(await peutEcrire())) {
      afficherPaywall(langue, () => router.push("/premium"));
      return;
    }
    if (panier.length === 0) {
      showToast(t("vente_panier_vide", langue), "error");
      return;
    }
    if (panier.some((l) => l.quantite < 1)) {
      showToast(t("vente_quantite_minimum", langue), "error");
      return;
    }
    if (modePaiement === "credit" && !client.trim()) {
      showToast(t("vente_credit_nom_requis", langue), "error");
      return;
    }
    if (clientTelephone.trim()) {
      const validation = validerTelephone(clientTelephone.trim(), pays, langue);
      if (!validation.valide) {
        showToast(validation.message ?? t("inscription_verifie_numero", langue), "error");
        return;
      }
    }

    setChargement(true);
    const userId = await obtenirUserId();
    if (!userId) { setChargement(false); return; }

    const { venteIds } = await creerVente({
      userId,
      lignes: panier,
      tauxTva: tvaActive ? TAUX_TVA : null,
      clientNom: client,
      clientTelephone: clientTelephone.trim() ? `${pays.indicatif}${clientTelephone.replace(/\s/g, "")}` : null,
      modePaiement,
      dateEcheance: dateEcheance || null,
      source: "manuel",
    });

    if (genererFacture && venteIds.length > 0) {
      const factureId = await creerFactureDepuisVentes(userId, venteIds);
      setChargement(false);
      router.replace(`/factures/${factureId}`);
      return;
    }

    setChargement(false);
    setRecuPanier(panier.map((l) => ({ nom: l.unite === "detail" && l.detail?.uniteDetail ? `${l.nom} (${l.detail.uniteDetail})` : l.nom, quantite: l.quantite, prixUnitaire: l.prixUnitaire })));
    setRecuTotal(totalTTC);
    setRecuNom(client.trim());
    setRecuTelephone(clientTelephone.trim());
    setModalRecuOuvert(true);
  }

  async function envoyerRecu() {
    const validation = validerTelephone(recuTelephone.trim(), pays, langue);
    if (!validation.valide) {
      showToast(validation.message ?? t("inscription_verifie_numero", langue), "error");
      return;
    }
    const telephoneComplet = `${pays.indicatif}${recuTelephone.replace(/\s/g, "")}`;
    const pdf = await genererRecuPdf(recuNom.trim() || null, telephoneComplet, recuPanier, recuTotal, langue, false).catch(() => undefined);
    const message = texteRecu({ boutique: nomBoutique, client: recuNom.trim() || null, lignes: recuPanier, total: recuTotal });
    const ouvert = await envoyerSurWhatsapp({ telephone: telephoneComplet, message, pdfUri: pdf ?? null });
    if (!ouvert) showToast(t("recu_whatsapp_indisponible" as any, langue) as string, "error");
    setModalRecuOuvert(false);
    router.back();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">

        <View style={styles.entete}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.boutonRetour} accessibilityLabel="Retour">
            <Feather name="arrow-left" size={21} color={colors.textPrimary} />
          </Pressable>
          <Text numberOfLines={1} style={[styles.titreEntete, { color: colors.textPrimary }]}>
            {t("vente_nouvelle_titre", langue)}
          </Text>
          <View style={styles.actionsEntete}>
            <Pressable onPress={ouvrirSelecteurProduit} style={[styles.boutonEntete, { borderColor: colors.border }]} accessibilityLabel={t("vente_ajouter_produit", langue)}>
              <Feather name="plus" size={21} color={colors.textPrimary} />
            </Pressable>
            <Pressable onPress={ouvrirScanner} style={[styles.boutonEntete, { borderColor: colors.border }]} accessibilityLabel={t("vente_scanner", langue)}>
              <MaterialCommunityIcons name="barcode-scan" size={21} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {enAttente.length > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 6 }}>{langue === "fr" ? `EN ATTENTE (${enAttente.length})` : `ON HOLD (${enAttente.length})`}</Text>
            {enAttente.map((v) => (
              <Pressable key={v.id} onPress={() => reprendreAttente(v.id)} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 6 }}>
                <Feather name="pause-circle" size={18} color={colors.accent} />
                <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 13.5, fontWeight: "600" }}>{v.client || (langue === "fr" ? "Sans nom" : "No name")} · {v.panier.length} {langue === "fr" ? "article(s)" : "item(s)"}</Text>
                <Text style={{ color: colors.accent, fontSize: 13, fontWeight: "700" }}>{langue === "fr" ? "Reprendre" : "Resume"}</Text>
              </Pressable>
            ))}
          </View>
        )}

        {panier.length === 0 && (
  <View style={styles.etatVidePanier}>
    <View
      style={[
        styles.iconeEtatVide,
        { backgroundColor: colors.accentBg },
      ]}
    >
      <Feather
        name="package"
        size={42}
        color={colors.accent}
      />
    </View>

    <Text
      style={{
        color: colors.textMuted,
        fontSize: 13,
        marginTop: 12,
        textAlign: "center",
      }}
    >
      {t("vente_pas_de_produit", langue)}
    </Text>
  </View>
)}

        {panier.map((ligne, i) => (
          <View key={i} style={[styles.cartePanier, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable onPress={() => retirerDuPanier(i)} hitSlop={10} style={styles.boutonRetirerLigne}>
              <Feather name="x" size={13} color={colors.textMuted} />
            </Pressable>
            <View style={styles.lignePanierHaut}>
              <AvatarNom nom={ligne.nom} imageUri={ligne.imageUri} taille={44} />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "600" }}>{ligne.nom}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{formater(ligne.prixUnitaire)}</Text>
              </View>
              <Text style={{ color: colors.accent, fontSize: 15, fontWeight: "700" }}>{formater(ligne.quantite * ligne.prixUnitaire)}</Text>
            </View>
            {ligne.detail && (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                {(["lot", "detail"] as const).map((u) => {
                  const actif = (ligne.unite ?? "lot") === u;
                  const nomU = u === "lot" ? (ligne.detail!.uniteGros || (langue === "fr" ? "Lot" : "Pack")) : (ligne.detail!.uniteDetail || (langue === "fr" ? "Unité" : "Unit"));
                  return (
                    <Pressable key={u} onPress={() => changerUnite(i, u)} style={{ flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: "center", borderWidth: 1.5, borderColor: actif ? colors.accent : colors.border, backgroundColor: actif ? colors.accentBg : "transparent" }}>
                      <Text style={{ color: actif ? colors.accent : colors.textSecondary, fontWeight: "700", fontSize: 13, textTransform: "capitalize" }}>{nomU}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            <View style={[styles.stepper, { backgroundColor: colors.background }]}>
              <Pressable onPress={() => modifierQuantite(i, -1)} style={[styles.boutonStepper, { borderColor: colors.border }]}>
                <Feather name="minus" size={18} color={colors.textPrimary} />
              </Pressable>
              <TextInput
                value={quantitesBrouillon[i] ?? String(ligne.quantite)}
                onChangeText={(v) => modifierQuantiteManuelle(i, v)}
                onEndEditing={() => validerQuantiteManuelle(i)}
                onBlur={() => validerQuantiteManuelle(i)}
                keyboardType="numeric"
                style={{ width: 56, textAlign: "center", color: colors.textPrimary, fontSize: 18, fontWeight: "700" }}
              />
              <Pressable onPress={() => modifierQuantite(i, 1)} style={[styles.boutonStepper, { borderColor: colors.border }]}>
                <Feather name="plus" size={18} color={colors.textPrimary} />
              </Pressable>
            </View>
          </View>
        ))}

        <View style={styles.rangeeOutils}>
          <Pressable onPress={() => ouvrirOutilIA("/vente/vocal", accesVocal, langue)} style={[styles.tuileOutil, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <IconeIA type="vocal" taille={20} couleur={colors.textPrimary} />
            <Text numberOfLines={2} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "600", textAlign: "center", marginTop: 7 }}>
              {t("fab_vente_vocale", langue)}
            </Text>
          </Pressable>
          <Pressable onPress={() => ouvrirOutilIA("/scan-facture", accesScan, langue)} style={[styles.tuileOutil, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <IconeIA type="scan" taille={20} couleur={colors.textPrimary} />
            <Text numberOfLines={2} style={{ color: colors.textPrimary, fontSize: 12, fontWeight: "600", textAlign: "center", marginTop: 7 }}>
              {t("fab_scanner_facture", langue)}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>{t("vente_client_facultatif", langue)}</Text>
        <View style={styles.ligneChampBouton}>
          <TextInput
            value={client}
            onChangeText={setClient}
            placeholder={t("vente_nom_client", langue)}
            placeholderTextColor={colors.textMuted}
            style={[styles.input, styles.inputJointGauche, { flex: 1, borderColor: colors.border, color: colors.textPrimary }]}
          />
          <Pressable onPress={ouvrirSelecteurClient} style={[styles.boutonImporter, styles.inputJointDroite, { backgroundColor: colors.accentBg, borderColor: colors.border }]} accessibilityLabel={t("clients_vide_titre", langue)}>
            <Feather name="users" size={17} color={colors.accent} />
          </Pressable>
        </View>

        <View style={[styles.ligneNumero, { marginBottom: 14 }]}>
          <Pressable onPress={() => router.push("/pays")} style={[styles.indicatif, styles.inputJointGauche, { borderColor: colors.border }]}>
            <Text style={{ fontSize: 14, color: colors.textPrimary }}>{pays.drapeau} {pays.indicatif}</Text>
            <Feather name="chevron-down" size={12} color={colors.textMuted} />
          </Pressable>
          <TextInput
            value={clientTelephone}
            onChangeText={setClientTelephone}
            placeholder={t("vente_client_telephone", langue)}
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            style={[styles.input, styles.inputJointDroite, { flex: 1, borderColor: colors.border, color: colors.textPrimary }]}
          />
        </View>

        {modePaiement === "credit" && (
          <>
            <Text style={[styles.label, { marginTop: 12 }]}>{t("nouvelle_creance_echeance", langue)}</Text>
            <Pressable onPress={() => setAfficherDateEcheance(true)} style={[styles.selecteurDate, { borderColor: colors.border }]}>
              <Text style={{ color: dateEcheance ? colors.textPrimary : colors.textMuted, fontSize: 14 }}>{dateEcheance || "AAAA-MM-JJ"}</Text>
              <Feather name="calendar" size={15} color={colors.textMuted} />
            </Pressable>
            {afficherDateEcheance && (
              <DateTimePicker
                value={dateEcheance ? new Date(dateEcheance) : new Date()}
                mode="date"
                onChange={(event: any, date?: Date) => {
                  setAfficherDateEcheance(false);
                  if (event.type === "set" && date) setDateEcheance(formaterDateSeule(date));
                }}
              />
            )}
          </>
        )}

        <Text style={[styles.label, { marginTop: 4 }]}>{t("vente_mode_paiement", langue)}</Text>
        <View style={styles.ligneDeux}>
          {(["cash", "momo", "credit"] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => setModePaiement(m)}
              style={[styles.choix, { borderColor: modePaiement === m ? colors.accent : colors.border, borderWidth: modePaiement === m ? 2 : 1 }]}
            >
              <Text style={{ color: modePaiement === m ? colors.accent : colors.textPrimary, fontSize: 12 }}>
                {t(`vente_paiement_${m}` as any, langue)}
              </Text>
            </Pressable>
          ))}
        </View>

        <Modal visible={selecteurProduitOuvert} transparent animationType="slide">
          <Pressable style={styles.fondModal} onPress={() => setSelecteurProduitOuvert(false)}>
            <Pressable style={[styles.feuille, { backgroundColor: colors.surface }]} onPress={() => {}}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={[styles.rechercheSelecteur, { flex: 1, borderColor: colors.border, backgroundColor: colors.background }]}>
                  <Feather name="search" size={15} color={colors.textMuted} />
                  <TextInput
                    value={rechercheProduit}
                    onChangeText={setRechercheProduit}
                    placeholder={t("stock_recherche", langue)}
                    placeholderTextColor={colors.textMuted}
                    style={{ flex: 1, marginLeft: 8, color: colors.textPrimary, fontSize: 14, paddingVertical: 0 }}
                  />
                </View>
                <Pressable
                  onPress={basculerModeSelecteur}
                  accessibilityLabel={t(modeAffichageSelecteur === "grille" ? "stock_affichage_grille" : "stock_affichage_liste", langue) as string}
                  style={[styles.boutonBascule, { borderColor: colors.border }]}
                >
                  <Feather name={modeAffichageSelecteur === "grille" ? "grid" : "list"} size={16} color={colors.textSecondary} />
                </Pressable>
              </View>

              {produits.length === 0 ? (
                <View style={{ alignItems: "center", paddingVertical: 24 }}>
                  <Feather name="package" size={28} color={colors.textMuted} />
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 10, textAlign: "center" }}>{t("stock_aucun_resultat", langue)}</Text>
                  <Pressable
                    onPress={() => { setSelecteurProduitOuvert(false); router.push("/produit/nouveau"); }}
                    style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 }}
                  >
                    <Feather name="plus" size={14} color="#fff" />
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{t("stock_ajouter_produit", langue)}</Text>
                  </Pressable>
                </View>
              ) : (
                <ScrollView keyboardShouldPersistTaps="handled">
                  {(() => {
                    const filtres = produits.filter((p) => p.nom.toLowerCase().includes(rechercheProduit.toLowerCase()));
                    const rendreCarteGrille = (p: Produit) => {
                      const selectionne = selectionProduits.has(p.id);
                      const rupture = p.quantiteStock <= 0;
                      return (
                        <Pressable
                          key={p.id}
                          onPress={() => basculerSelectionProduit(p.id)}
                          style={[styles.carteGrilleSelecteur, { borderColor: selectionne ? colors.accent : colors.border, backgroundColor: colors.background }]}
                        >
                          <View style={[styles.checkbox, styles.checkboxGrille, { borderColor: selectionne ? colors.accent : colors.border, backgroundColor: selectionne ? colors.accent : colors.surface }]}>
                            {selectionne && <Feather name="check" size={12} color="#fff" />}
                          </View>
                          <AvatarNom nom={p.nom} imageUri={p.imageUri} taille={44} />
                          <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 13, marginTop: 6 }}>{p.nom}</Text>
                          <Text style={{ color: rupture ? colors.danger : colors.textMuted, fontSize: 11, marginTop: 2 }}>
                            {rupture ? t("stock_statut_rupture", langue) : `${t("vente_en_stock_court", langue)} ${p.quantiteStock}`}
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>{formater(p.prixVente)}</Text>
                        </Pressable>
                      );
                    };
                    if (modeAffichageSelecteur === "grille") {
                      const paires: Produit[][] = [];
                      for (let i = 0; i < filtres.length; i += 2) paires.push(filtres.slice(i, i + 2));
                      return paires.map((paire, i) => (
                        <View key={i} style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
                          {paire.map(rendreCarteGrille)}
                          {paire.length === 1 && <View style={{ flex: 1 }} />}
                        </View>
                      ));
                    }
                    return filtres.map((p) => {
                      const selectionne = selectionProduits.has(p.id);
                      const rupture = p.quantiteStock <= 0;
                      return (
                        <Pressable key={p.id} onPress={() => basculerSelectionProduit(p.id)} style={[styles.ligneChoixModal, { borderBottomColor: colors.border }]}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
                            <View style={[styles.checkbox, { borderColor: selectionne ? colors.accent : colors.border, backgroundColor: selectionne ? colors.accent : "transparent" }]}>
                              {selectionne && <Feather name="check" size={12} color="#fff" />}
                            </View>
                            <AvatarNom nom={p.nom} imageUri={p.imageUri} taille={38} />
                            <View>
                              <Text style={{ color: colors.textPrimary, fontSize: 14 }}>{p.nom}</Text>
                              <Text style={{ color: rupture ? colors.danger : colors.textMuted, fontSize: 11 }}>
                                {rupture ? t("stock_statut_rupture", langue) : `${t("vente_en_stock_court", langue)} ${p.quantiteStock}`}
                              </Text>
                            </View>
                          </View>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>{formater(p.prixVente)}</Text>
                        </Pressable>
                      );
                    });
                  })()}
                </ScrollView>
              )}
              <Pressable
                onPress={confirmerSelection}
                disabled={selectionProduits.size === 0}
                style={[styles.boutonConfirmer, { backgroundColor: colors.accent, opacity: selectionProduits.size === 0 ? 0.5 : 1 }]}
              >
                <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>
                  {t("vente_ajouter_produit", langue)}{selectionProduits.size > 0 ? ` (${selectionProduits.size})` : ""}
                </Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </Modal>

        <Modal visible={selecteurClientOuvert} transparent animationType="slide">
          <Pressable style={styles.fondModal} onPress={() => setSelecteurClientOuvert(false)}>
            <View style={[styles.feuille, { backgroundColor: colors.surface }]}>
              {clients.length === 0 ? (
                <View style={{ alignItems: "center", paddingVertical: 24 }}>
                  <Feather name="users" size={28} color={colors.textMuted} />
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 10, textAlign: "center" }}>{t("clients_vide_titre", langue)}</Text>
                </View>
              ) : (
                <ScrollView>
                  {clients.map((c) => (
                    <Pressable key={c.nom} onPress={() => importerClient(c)} style={[styles.ligneChoixModal, { borderBottomColor: colors.border }]}>
                      <Text style={{ color: colors.textPrimary, fontSize: 14 }}>{c.nom}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
          </Pressable>
        </Modal>

        <Modal visible={scannerOuvert} animationType="slide">
          <View style={{ flex: 1, backgroundColor: "#000" }}>
            {permissionCamera?.granted ? (
              <>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  onBarcodeScanned={surBarcodeScanne}
                  barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "qr"] }}
                />
                <View style={styles.scannerOverlay}>
                  <View style={styles.scannerEntete}>
                    <Pressable onPress={quitterScanner}><Feather name="x" size={22} color="#fff" /></Pressable>
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "500" }}>{t("vente_scanner", langue)}</Text>
                    <View style={{ width: 22 }} />
                  </View>
                  <View style={styles.scannerCadre} />
                  <Text style={styles.scannerAide}>{t("vente_scan_aide", langue)}</Text>
                </View>
                {resultatScan && (
                  <View style={styles.overlayResultatScan}>
                    <View style={[styles.carteResultatScan, { backgroundColor: colors.surface }]}>
                      <Feather name={resultatScan.type === "trouve" ? "check-circle" : "alert-circle"} size={32} color={resultatScan.type === "trouve" ? colors.success : colors.warning} />
                      <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: "600", marginTop: 8, textAlign: "center" }}>
                        {resultatScan.type === "trouve" ? resultatScan.produit.nom : t("vente_scan_produit_introuvable", langue)}
                      </Text>
                      {resultatScan.type === "trouve" ? (
                        <>
                          <Pressable onPress={ajouterResultatAuPanier} style={[styles.boutonResultatScan, { backgroundColor: colors.accent }]}>
                            <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{t("vente_scan_ajouter_vente", langue)}</Text>
                          </Pressable>
                          <Pressable onPress={reanalyser} style={[styles.boutonResultatScan, { borderColor: colors.border, borderWidth: 1 }]}>
                            <Text style={{ color: colors.textPrimary, fontSize: 13 }}>{t("vente_scan_reanalyser", langue)}</Text>
                          </Pressable>
                        </>
                      ) : (
                        <Pressable onPress={reanalyser} style={[styles.boutonResultatScan, { borderColor: colors.border, borderWidth: 1 }]}>
                          <Text style={{ color: colors.textPrimary, fontSize: 13 }}>{t("vente_scan_reanalyser", langue)}</Text>
                        </Pressable>
                      )}
                      <Pressable onPress={quitterScanner} style={{ marginTop: 12 }}>
                        <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t("scan_quitter", langue)}</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </>
            ) : (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
                <Text style={{ color: "#fff", marginBottom: 16, textAlign: "center" }}>{t("vente_camera_permission", langue)}</Text>
                <Pressable onPress={demanderPermissionCamera} style={{ backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8 }}>
                  <Text style={{ color: "#fff" }}>{t("vente_camera_autoriser", langue)}</Text>
                </Pressable>
              </View>
            )}
          </View>
        </Modal>

        <Modal visible={modalRecuOuvert} transparent animationType="fade" onRequestClose={() => { setModalRecuOuvert(false); router.back(); }}>
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <View style={styles.fondModalCentre}>
              <View style={[styles.carteModalCentre, { backgroundColor: colors.surface }]}>
                <View style={[styles.iconeModalCentre, { backgroundColor: colors.successBg }]}>
                  <Feather name="check-circle" size={24} color={colors.success} />
                </View>
                <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: "600", textAlign: "center" }}>{t("recu_proposer_titre", langue)}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: "center", marginTop: 6 }}>{t("recu_proposer_texte", langue)}</Text>
                <TextInput
                  value={recuNom}
                  onChangeText={setRecuNom}
                  placeholder={t("recu_modal_nom", langue)}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.inputModal, { borderColor: colors.border, color: colors.textPrimary }]}
                />
                <TextInput
                  value={recuTelephone}
                  onChangeText={setRecuTelephone}
                  placeholder={t("recu_modal_telephone", langue)}
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  style={[styles.inputModal, { borderColor: colors.border, color: colors.textPrimary }]}
                />
                <Pressable onPress={() => setApercuRecu(true)} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 12, paddingVertical: 8 }}>
                  <Feather name="eye" size={15} color={colors.accent} />
                  <Text style={{ color: colors.accent, fontSize: 14, fontWeight: "600" }}>{t("recu_voir" as any, langue) as string}</Text>
                </Pressable>
                <View style={{ flexDirection: "row", gap: 10, marginTop: 8, alignSelf: "stretch" }}>
                  <Pressable onPress={() => { setModalRecuOuvert(false); router.back(); }} style={[styles.boutonModal, { borderColor: colors.border, borderWidth: 1 }]}>
                    <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: "500" }}>{t("rappel_essai_plus_tard", langue)}</Text>
                  </Pressable>
                  <Pressable onPress={envoyerRecu} style={[styles.boutonModal, { backgroundColor: "#25D366" }]}>
                    <Feather name="send" size={14} color="#fff" />
                    <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>{t("recu_partager", langue)}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
        <ApercuRecu visible={apercuRecu} onFermer={() => setApercuRecu(false)} boutique={nomBoutique} client={recuNom.trim() || null} telephone={recuTelephone.trim() ? `${pays.indicatif}${recuTelephone.replace(/\s/g, "")}` : null} lignes={recuPanier} total={recuTotal} />
      </ScrollView>

      <BarreFixe style={{ padding: 14, paddingBottom: 22, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
        {pertes.length > 0 && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 10, backgroundColor: colors.dangerBg, marginBottom: 10 }}>
            <Feather name="alert-triangle" size={16} color={colors.danger} />
            <Text style={{ flex: 1, color: colors.danger, fontSize: 12.5, fontWeight: "700" }}>
              {langue === "fr" ? `Vente à perte : −${formater(perteTotale)} (${pertes.map((l) => l.nom).join(", ")} sous le prix d'achat)` : `Selling at a loss: −${formater(perteTotale)} (${pertes.map((l) => l.nom).join(", ")} below cost)`}
            </Text>
          </View>
        )}
        {panier.length > 0 && (
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{t("vente_total", langue)}</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: "800" }}>{formater(totalTTC)}</Text>
          </View>
        )}
        {panier.length > 0 && (
          <Pressable onPress={() => setTvaActive((v) => !v)} style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <Feather name={tvaActive ? "check-square" : "square"} size={18} color={tvaActive ? colors.accent : colors.textMuted} />
            <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1 }}>{langue === "fr" ? `Ajouter la TVA (${TAUX_TVA} %)` : `Add VAT (${TAUX_TVA}%)`}</Text>
            {tvaActive && <Text style={{ color: colors.textMuted, fontSize: 12 }}>{formater(total)} + {formater(montantTva)}</Text>}
          </Pressable>
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={() => sauvegarder(false)} disabled={chargement} style={[styles.boutonSauver, { backgroundColor: colors.accent, flex: 1, marginTop: 0, opacity: chargement ? 0.6 : 1 }]}>
            <Feather name="check" size={16} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>{chargement ? "..." : t("vente_enregistrer", langue)}</Text>
          </Pressable>
          <MenuContextuel
            grand
            actions={[
              { label: t("vente_generer_facture", langue) as string, icone: "file-text", onPress: () => sauvegarder(true) },
              { label: langue === "fr" ? "Mettre en attente" : "Hold this sale", icone: "pause-circle", onPress: mettreEnAttente },
            ]}
          />
        </View>
      </BarreFixe>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingTop: 16, paddingBottom: 24 },
  entete: { flexDirection: "row", alignItems: "center", marginBottom: 18, minHeight: 44, marginTop: 18 },
  boutonRetour: { width: 36, height: 40, alignItems: "flex-start", justifyContent: "center" },
  titreEntete: { flex: 1, fontSize: 14, fontWeight: "700" },
  actionsEntete: { flexDirection: "row", alignItems: "center", gap: 5 },
  boutonEntete: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 12, marginBottom: 8, color: "#888" },
  lignePanier: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, paddingVertical: 8 },
  cartePanier: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 10 },
  lignePanierHaut: { flexDirection: "row", alignItems: "center" },
  boutonRetirerLigne: { position: "absolute", top: 8, right: 8, zIndex: 1 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", alignSelf: "center", gap: 4, marginTop: 10, borderRadius: 24, padding: 4 },
  boutonStepper: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
  boutonQte: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", borderWidth: 1.5 },
  rangeeOutils: { flexDirection: "row", gap: 10, marginTop: 8, marginBottom: 20 },
  tuileOutil: { flex: 1, minHeight: 76, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  boutonAjouterProduit: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1, borderStyle: "dashed", borderRadius: 8, paddingVertical: 11, marginTop: 20, marginBottom: 14 },
  bandeauTotal: { padding: 12, borderRadius: 10, marginBottom: 16, alignItems: "center" },
  ligneChampBouton: { flexDirection: "row", marginBottom: 14 },
  ligneNumero: { flexDirection: "row" },
  inputJointGauche: { borderTopRightRadius: 0, borderBottomRightRadius: 0, marginRight: -1 },
  inputJointDroite: { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  indicatif: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1 },
  input: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  boutonImporter: { width: 46, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1 },
  selecteurDate: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 14 },
  ligneDeux: { flexDirection: "row", gap: 10 },
  choix: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: "center" },
  boutonSauver: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 10, marginTop: 10 },
  fondModal: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  feuille: { maxHeight: "75%", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16 },
  rechercheSelecteur: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, height: 42, marginBottom: 10 },
  ligneChoixModal: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, borderBottomWidth: 1 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  boutonBascule: { width: 42, height: 42, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  carteGrilleSelecteur: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 10, alignItems: "center" },
  checkboxGrille: { position: "absolute", top: 8, right: 8, zIndex: 1 },
  boutonConfirmer: { paddingVertical: 13, borderRadius: 10, alignItems: "center", marginTop: 12 },
  scannerOverlay: { flex: 1, justifyContent: "space-between", padding: 16, paddingTop: 50, paddingBottom: 40 },
  scannerEntete: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  scannerCadre: { flex: 1, alignSelf: "stretch", marginVertical: 18, borderWidth: 2, borderColor: "rgba(255,255,255,0.85)", borderRadius: 22 },
  scannerAide: { color: "#fff", fontSize: 13, fontWeight: "600", marginTop: 0, backgroundColor: "rgba(0,0,0,0.5)", paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20, alignSelf: "center" },
  overlayResultatScan: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.7)", alignItems: "center", justifyContent: "center", padding: 24 },
  carteResultatScan: { width: "100%", maxWidth: 340, borderRadius: 16, padding: 20, alignItems: "center" },
  boutonResultatScan: { alignSelf: "stretch", paddingVertical: 12, borderRadius: 8, alignItems: "center", justifyContent: "center", marginTop: 10 },
  fondModalCentre: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: 24 },
  carteModalCentre: { width: "100%", maxWidth: 340, borderRadius: 16, padding: 24, alignItems: "center" },
  iconeModalCentre: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  inputModal: { alignSelf: "stretch", borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, marginTop: 10 },
  boutonModal: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  etatVidePanier: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
    marginBottom: 10,
  },

  iconeEtatVide: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",
  },
});
