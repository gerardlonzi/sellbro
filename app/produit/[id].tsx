import { BarreFixe } from "@/components/BarreFixe";
import { useEffect, useRef, useState } from "react";
import { View, Pressable, ScrollView, StyleSheet, Alert, ActivityIndicator, Modal, KeyboardAvoidingView, Platform, useWindowDimensions } from "react-native";
import { Text, TextInput } from "@/components/Texte";
import { router, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useTheme } from "@/lib/theme/ThemeProvider";
import { useToast } from "@/lib/toast/ToastProvider";
import { useLangue, t } from "@/lib/i18n";
import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { obtenirUserId } from "@/lib/auth/userCache";
import { enregistrerActivite } from "@/lib/audit/journal";
import { peutEcrire } from "@/lib/trial/gate";
import { afficherPaywall } from "@/lib/trial/paywall";
import { supprimerEnregistrement } from "@/lib/database/supprimer";
import { televerserImagesLocales, estImageLocale } from "@/lib/storage/images";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";
import { calculerBenefice } from "@/lib/ventes/benefice";
import { BlocDetail } from "@/components/BlocDetail";
import type { ChampsDetail } from "@/lib/produits/detail";
import { ImageCachee } from "@/components/ImageCachee";
import { AvatarNom } from "@/components/AvatarNom";
import { useCurrency } from "@/lib/currency/CurrencyProvider";

export default function DetailProduit() {
  const { colors } = useTheme();
  const { langue } = useLangue();
  const { showToast } = useToast();
  const { formater } = useCurrency();
  const { width: largeur } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [chargement, setChargement] = useState(true);
  const [detail, setDetail] = useState<ChampsDetail | null>(null);
  const [enregistrement, setEnregistrement] = useState(false);
  const [nom, setNom] = useState("");
  const [prixVente, setPrixVente] = useState("");
  const [prixAchat, setPrixAchat] = useState("");
  const [quantite, setQuantite] = useState("");
  const [seuilAlerte, setSeuilAlerte] = useState("");
  const [champsSupp, setChampsSupp] = useState<Record<string, string>>({});

  const [images, setImages] = useState<string[]>([]);
  const [cameraOuverte, setCameraOuverte] = useState(false);
  const [permissionCamera, demanderPermissionCamera] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const [stats, setStats] = useState({ nbVentes: 0, ca: 0, benefice: 0, topClients: [] as { nom: string; montant: number }[] });

  useEffect(() => {
    charger();
  }, [id]);

  async function charger() {
    setChargement(true);
    const p = (await database.get("produits").find(id)) as any;
    if (p) {
      setNom(p.nom);
      setPrixVente(String(p.prixVente));
      setPrixAchat(p.prixAchat != null ? String(p.prixAchat) : "");
      setQuantite(String(p.quantiteStock));
      setSeuilAlerte(String(p.seuilAlerte));
      setChampsSupp(p.champsSupplementaires ?? {});
      {
        const c0: any = p.champsSupplementaires ?? {};
        setDetail(Number(c0.unites_par_lot) >= 2 ? { unites_par_lot: String(c0.unites_par_lot), unite_gros: c0.unite_gros ?? "", unite_detail: c0.unite_detail ?? "", prix_detail: c0.prix_detail ? String(c0.prix_detail) : "" } : null);
      }

      const cs = p.champsSupplementaires ?? {};
      try {
        setImages(cs.images ? JSON.parse(cs.images) : cs.image_uri ? [cs.image_uri] : []);
      } catch {
        setImages([]);
      }
    }

    const ventes = await database.get("ventes").query(Q.where("produit_id", id)).fetch();
    const ventesList = ventes as any[];
    const nbVentes = ventesList.reduce((s, v) => s + v.quantite, 0);
    const ca = ventesList.reduce((s, v) => s + v.quantite * v.prixUnitaire, 0);
    const clientsMap: Record<string, number> = {};
    for (const v of ventesList) {
      if (v.clientNom) clientsMap[v.clientNom] = (clientsMap[v.clientNom] ?? 0) + v.quantite * v.prixUnitaire;
    }
    const topClients = Object.entries(clientsMap).map(([nom, montant]) => ({ nom, montant })).sort((a, b) => b.montant - a.montant).slice(0, 3);

    const produitsParId = new Map([[id, { prixAchat: (p as any)?.prixAchat ?? null }]]);
    setStats({ nbVentes, ca, benefice: calculerBenefice(ventesList, produitsParId), topClients });

    setChargement(false);
  }

  async function ajouterImages() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return;
    const resultat = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsMultipleSelection: true,
    });
    if (!resultat.canceled) {
      setImages((actuel) => [...actuel, ...resultat.assets.map((a) => a.uri)]);
    }
  }

  async function prendrePhoto() {
    if (!permissionCamera?.granted) {
      const res = await demanderPermissionCamera();
      if (!res.granted) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return;
        const resultat = await ImagePicker.launchCameraAsync({ quality: 0.7 });
        if (!resultat.canceled) setImages((actuel) => [...actuel, resultat.assets[0].uri]);
        return;
      }
    }
    setCameraOuverte(true);
  }

  async function capturerPhoto() {
    if (!cameraRef.current) return;
    const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
    if (photo?.uri) setImages((actuel) => [...actuel, photo.uri]);
    setCameraOuverte(false);
  }

  async function sauvegarder() {
    if (enregistrement) return;
    if (!(await peutEcrire())) {
      afficherPaywall(langue, () => router.push("/premium"));
      return;
    }
    setEnregistrement(true);
    try {
      const p = await database.get("produits").find(id);
      const userId = await obtenirUserId();

      const imagesDistantes = images;
      const ancien = (p as any);
      const ancienPrix = ancien.prixVente;
      const ancienStock = ancien.quantiteStock;
      const nouveauPrix = Number(prixVente);
      const nouveauStock = Number(quantite) || 0;

      const nouveauxChamps: Record<string, string> = { ...champsSupp };
      for (const k of ["unites_par_lot", "unite_gros", "unite_detail", "prix_detail", "reste_detail"]) if (!detail || (k === "reste_detail" && false)) delete nouveauxChamps[k];
      if (detail && Number(detail.unites_par_lot) >= 2) {
        nouveauxChamps.unites_par_lot = String(Number(detail.unites_par_lot));
        for (const k of ["unite_gros", "unite_detail", "prix_detail"] as const) { if (detail[k]) nouveauxChamps[k] = detail[k] as string; else delete nouveauxChamps[k]; }
      }
      delete nouveauxChamps.image_uri;
      if (imagesDistantes.length > 0) nouveauxChamps.images = JSON.stringify(imagesDistantes);
      else delete nouveauxChamps.images;

      await database.write(async () => {
        await (p as any).update((x: any) => {
          x.nom = nom;
          x.prixVente = nouveauPrix;
          x.prixAchat = Number(prixAchat) || null;
          x.quantiteStock = nouveauStock;
          x.seuilAlerte = Number(seuilAlerte) || 5;
          x.champsSupplementairesJson = JSON.stringify(nouveauxChamps);
          x.synchronise = false;
        });
      });
      setChampsSupp(nouveauxChamps);
      setImages(imagesDistantes);

      if (userId && imagesDistantes.some(estImageLocale)) {
        const idProduit = (p as any).id;
        const uris = imagesDistantes;
        (async () => {
          try {
            const distantes = await televerserImagesLocales(uris, "produits", userId);
            if (!distantes.some((u) => !estImageLocale(u))) return;
            const produit = (await database.get("produits").find(idProduit)) as any;
            const supp = JSON.parse(produit.champsSupplementairesJson || "{}");
            supp.images = JSON.stringify(distantes);
            await database.write(async () => {
              await produit.update((x: any) => {
                x.champsSupplementairesJson = JSON.stringify(supp);
                x.synchronise = false;
              });
            });
            synchroniserPourUtilisateurCourant().catch(() => {});
          } catch {}
        })();
      }

      const changements: string[] = [];
      if (nouveauPrix !== ancienPrix) changements.push(`prix changé de ${ancienPrix} à ${nouveauPrix}`);
      if (nouveauStock !== ancienStock) changements.push(`stock changé de ${ancienStock} à ${nouveauStock}`);
      const description = changements.length > 0
        ? `Produit modifié : ${nom} — ${changements.join(", ")}`
        : `Produit modifié : ${nom}`;

      await enregistrerActivite("produit", "modification", description);
      showToast(t("toast_produit_modifie", langue), "success");
      if (Number(prixAchat) > 0 && Number(prixVente) < Number(prixAchat)) {
        setTimeout(() => showToast(t("x_alerte_prix_perte", langue), "error"), 700);
      }
      router.back();
    } finally {
      setEnregistrement(false);
    }
  }

  async function confirmerSuppression() {

    if (!(await peutEcrire())) {
      afficherPaywall(langue, () => router.push("/premium"));
      return;
    }
    Alert.alert(t("categories_supprimer_confirmer", langue), "", [
      { text: t("popup_non", langue), style: "cancel" },
      {
        text: t("categories_supprimer_confirmer", langue),
        style: "destructive",
        onPress: async () => {
          if (enregistrement) return;
          setEnregistrement(true);
          try {
            const p = await database.get("produits").find(id);
            await database.write(async () => { await supprimerEnregistrement("produits", p as any); });
            await enregistrerActivite("produit", "suppression", `Produit supprimé : ${nom}`);
            showToast(t("toast_produit_supprime", langue), "success");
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

  const rupture = Number(quantite) === 0;
  const faible = !rupture && Number(quantite) <= (Number(seuilAlerte) || 5);
  const encreStock = rupture ? colors.danger : faible ? colors.warning : colors.accent;
  const fondStock = rupture ? colors.dangerBg : faible ? colors.warningBg : colors.accentBg;
  const marge = Number(prixAchat) > 0 && Number(prixVente) > 0 ? Math.round(((Number(prixVente) - Number(prixAchat)) / Number(prixVente)) * 100) : null;
  const valeurStock = (Number(prixAchat) || 0) * (Number(quantite) || 0);
  const detailsSupp: { label: string; valeur: string }[] = [
    { label: t("produit_champ_reference", langue), valeur: champsSupp.reference },
    { label: t("produit_champ_couleur", langue), valeur: champsSupp.couleur },
    { label: t("produit_champ_poids", langue), valeur: champsSupp.poids },
    { label: t("produit_champ_description", langue), valeur: champsSupp.description },
    { label: t("produit_champ_remarque", langue), valeur: champsSupp.remarque },
  ].filter((d) => !!d.valeur);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding">
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
      <View style={{ width: largeur, height: largeur * 0.72, backgroundColor: colors.accentBg }}>
        {images.length > 0 ? (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {images.map((uri, i) => (
              <ImageCachee key={`${uri}-${i}`} uri={uri} style={{ width: largeur, height: largeur * 0.72 }} />
            ))}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <AvatarNom nom={nom || "?"} taille={96} />
          </View>
        )}
        <View style={styles.barreHero}>
          <Pressable onPress={() => router.back()} style={styles.boutonRond} hitSlop={8}>
            <Feather name="arrow-left" size={18} color="#fff" />
          </Pressable>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Pressable onPress={() => router.push(`/produit/mouvements/${id}`)} style={styles.boutonRond} hitSlop={8}>
              <Feather name="clock" size={17} color="#fff" />
            </Pressable>
            <Pressable onPress={confirmerSuppression} style={styles.boutonRond} hitSlop={8}>
              <Feather name="trash-2" size={17} color="#fff" />
            </Pressable>
          </View>
        </View>
      </View>

      <View style={styles.corps}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: colors.textPrimary }} numberOfLines={2}>{nom}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}>
          <Text style={{ fontSize: 22, fontWeight: "800", color: colors.accent }}>{formater(Number(prixVente) || 0)}</Text>
          <View style={[styles.pastille, { backgroundColor: fondStock }]}>
            <View style={[styles.point, { backgroundColor: encreStock }]} />
            <Text style={{ color: encreStock, fontSize: 12.5, fontWeight: "700" }}>{quantite} {t("stock_en_stock", langue)}</Text>
          </View>
        </View>

        <View style={styles.rangeeStats}>
          <View style={[styles.tuile, { backgroundColor: colors.surface }]}>
            <Text style={[styles.tuileValeur, { color: colors.textPrimary }]}>{stats.nbVentes}</Text>
            <Text style={[styles.tuileLabel, { color: colors.textMuted }]}>{t("x_stats_ventes", langue)}</Text>
          </View>
          <View style={[styles.tuile, { backgroundColor: colors.surface }]}>
            <Text style={[styles.tuileValeur, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>{formater(stats.ca)}</Text>
            <Text style={[styles.tuileLabel, { color: colors.textMuted }]}>{t("x_stats_ca", langue)}</Text>
          </View>
          <View style={[styles.tuile, { backgroundColor: colors.surface }]}>
            <Text style={[styles.tuileValeur, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit>{formater(stats.benefice)}</Text>
            <Text style={[styles.tuileLabel, { color: colors.textMuted }]}>{t("x_stats_benefice", langue)}</Text>
          </View>
        </View>

        <View style={[styles.groupe, { borderTopColor: colors.border }]}>
          <LigneInfo label={t("produit_prix_achat", langue)} valeur={prixAchat ? formater(Number(prixAchat)) : "—"} colors={colors} />
          <LigneInfo
            label={marge !== null && marge < 0 ? (langue === "fr" ? "Perte" : "Loss") : t("x_marge", langue)}
            valeur={marge !== null ? (marge < 0 ? `${Math.abs(marge)} %  (−${formater(Number(prixAchat) - Number(prixVente))} ${langue === "fr" ? "par unité" : "per unit"})` : `${marge} %`) : "—"}
            colors={colors}
            couleur={marge !== null && marge < 0 ? colors.danger : undefined}
          />
          <LigneInfo label={t("x_valeur_stock", langue)} valeur={valeurStock > 0 ? formater(valeurStock) : "—"} colors={colors} />
          <LigneInfo label={t("produit_seuil", langue)} valeur={seuilAlerte || "—"} colors={colors} />
          {detailsSupp.map((d) => (
            <LigneInfo key={d.label} label={d.label} valeur={d.valeur} colors={colors} />
          ))}
        </View>

        {stats.topClients.length > 0 && (
          <View style={{ marginTop: 22 }}>
            <Text style={[styles.titreSection, { color: colors.textMuted }]}>{t("x_stats_clients", langue)}</Text>
            <View style={[styles.groupe, { borderTopColor: colors.border }]}>
              {stats.topClients.map((c) => (
                <LigneInfo key={c.nom} label={c.nom} valeur={formater(c.montant)} colors={colors} />
              ))}
            </View>
          </View>
        )}

        <View style={{ marginTop: 22 }}>
          <Text style={[styles.titreSection, { color: colors.textMuted }]}>{t("x_photos", langue)}</Text>
          <View style={styles.ligneImages}>
            {images.map((uri, i) => (
              <Pressable key={`${uri}-${i}`} onPress={() => setImages((actuel) => actuel.filter((_, idx) => idx !== i))}>
                <ImageCachee uri={uri} style={styles.miniatureImage} />
                <View style={[styles.badgeSupprImage, { backgroundColor: colors.danger }]}>
                  <Feather name="x" size={10} color="#fff" />
                </View>
              </Pressable>
            ))}
            <Pressable onPress={prendrePhoto} style={[styles.zoneImage, { borderColor: colors.border }]}>
              <Feather name="camera" size={20} color={colors.textMuted} />
            </Pressable>
            <Pressable onPress={ajouterImages} style={[styles.zoneImage, { borderColor: colors.border }]}>
              <Feather name="plus" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
        </View>

        <View style={{ marginTop: 22 }}>
          <Text style={[styles.titreSection, { color: colors.textMuted }]}>{t("x_modifier_produit", langue)}</Text>
          <Champ label={t("produit_nom_label", langue)} valeur={nom} onChange={setNom} colors={colors} />
          <View style={styles.ligneDeux}>
            <Champ label={t("produit_prix_vente", langue)} valeur={prixVente} onChange={setPrixVente} numerique colors={colors} style={{ flex: 1 }} />
            <Champ label={t("produit_prix_achat", langue)} valeur={prixAchat} onChange={setPrixAchat} numerique colors={colors} style={{ flex: 1 }} />
          </View>
          <BlocDetail valeur={detail} onChange={setDetail} prixVente={Number(prixVente) || 0} prixAchat={Number(prixAchat) || 0} />
          <View style={styles.ligneDeux}>
            <Champ label={t("produit_quantite", langue)} valeur={quantite} onChange={setQuantite} numerique colors={colors} style={{ flex: 1 }} />
            <Champ label={t("produit_seuil", langue)} valeur={seuilAlerte} onChange={setSeuilAlerte} numerique colors={colors} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </ScrollView>

      <BarreFixe style={{ padding: 16, paddingBottom: 24, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
        <Pressable onPress={sauvegarder} disabled={enregistrement} style={{ backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 10, alignItems: "center", opacity: enregistrement ? 0.6 : 1 }}>
          <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>{enregistrement ? "..." : t("produit_sauver", langue)}</Text>
        </Pressable>
      </BarreFixe>

      <Modal visible={cameraOuverte} animationType="slide" onRequestClose={() => setCameraOuverte(false)}>
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          {permissionCamera?.granted && (
            <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
          )}
          <View style={styles.overlayCamera}>
            <Pressable onPress={() => setCameraOuverte(false)} style={styles.boutonFermerCamera}>
              <Feather name="x" size={22} color="#fff" />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={capturerPhoto} style={styles.boutonCaptureCamera} />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function LigneInfo({ label, valeur, colors, couleur }: { label: string; valeur: string; colors: any; couleur?: string }) {
  return (
    <View style={[styles.ligneInfo, { borderBottomColor: colors.border }]}>
      <Text style={{ color: couleur ?? colors.textSecondary, fontSize: 13.5 }}>{label}</Text>
      <Text style={{ color: couleur ?? colors.textPrimary, fontSize: 13.5, fontWeight: couleur ? "800" : "600", flexShrink: 1, textAlign: "right", marginLeft: 16 }} numberOfLines={2}>{valeur}</Text>
    </View>
  );
}

function Champ({ label, valeur, onChange, numerique, colors, style }: any) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={{ fontSize: 12, color: colors.textSecondary, marginBottom: 6 }}>{label}</Text>
      <TextInput
        value={valeur}
        onChangeText={onChange}
        keyboardType={numerique ? "numeric" : "default"}
        style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, color: colors.textPrimary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  corps: { paddingHorizontal: 18, paddingTop: 18 },
  barreHero: { position: "absolute", top: 44, left: 14, right: 14, flexDirection: "row", justifyContent: "space-between" },
  boutonRond: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  pastille: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14 },
  point: { width: 7, height: 7, borderRadius: 4 },
  rangeeStats: { flexDirection: "row", gap: 10, marginTop: 18 },
  tuile: { flex: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 10, alignItems: "center" },
  tuileValeur: { fontSize: 15, fontWeight: "800" },
  tuileLabel: { fontSize: 10.5, fontWeight: "600", marginTop: 3 },
  groupe: { marginTop: 18, borderTopWidth: StyleSheet.hairlineWidth },
  ligneInfo: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  titreSection: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", marginBottom: 10 },
  ligneDeux: { flexDirection: "row", gap: 10 },
  imageProduit: { width: "100%", height: 160, borderRadius: 12, marginBottom: 16 },
  ligneImages: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  miniatureImage: { width: 80, height: 80, borderRadius: 8 },
  badgeSupprImage: { position: "absolute", top: -5, right: -5, width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  zoneImage: { width: 80, height: 80, borderWidth: 1, borderStyle: "dashed", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  overlayCamera: { flex: 1, justifyContent: "space-between", padding: 16, paddingTop: 50, paddingBottom: 40 },
  boutonFermerCamera: { alignSelf: "flex-start" },
  boutonCaptureCamera: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#fff", borderWidth: 4, borderColor: "rgba(255,255,255,0.3)", alignSelf: "center" },
  blocChamps: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 16 },
  ligneChamp: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 },
  pastilleCouleur: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#00000022" },
});