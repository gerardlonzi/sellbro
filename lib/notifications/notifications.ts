import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { obtenirUserId } from "@/lib/auth/userCache";
import { parserDateSeule } from "@/lib/formatDate";
import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";
import { t, Langue, detecterLangueSysteme } from "@/lib/i18n";
import { DEVISES } from "@/lib/currency/CurrencyProvider";
import { convertirDepuisFcfa } from "@/lib/currency/taux";
import { construireMorningBrief } from "@/lib/previsions/analyses";
import { enregistrerTokenPush } from "@/lib/notifications/push";

async function langueUtilisateur(): Promise<Langue> {
  try {
    const l = await AsyncStorage.getItem("boutika_langue");
    if (l === "fr" || l === "en") return l;
  } catch {}
  return detecterLangueSysteme();
}

async function formaterMontantNotif(montantFcfa: number): Promise<string> {
  try {
    const code = await AsyncStorage.getItem("boutika_devise");
    const devise = DEVISES.find((d) => d.code === code) ?? DEVISES[0];
    return `${convertirDepuisFcfa(montantFcfa, devise.code).toLocaleString()} ${devise.symbole}`;
  } catch {
    return `${montantFcfa.toLocaleString()} FCFA`;
  }
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const CLE_STOCK_FAIBLE = "notif_stock_faible_active";
const CLE_CRANCE_RETARD = "notif_creance_retard_active";

export const CLE_HEURES_NOTIF = "notif_heures_rappel";
const HEURES_DEFAUT = [9, 13, 18];

export const CLE_BRIEF_ACTIF = "notif_morning_brief_active";
export const CLE_BRIEF_HEURE = "notif_morning_heure";

export async function lireBriefReglages(): Promise<{ actif: boolean; heure: number; minute: number }> {
  const actif = await estActive(CLE_BRIEF_ACTIF);
  let minutes = 7 * 60 + 30;
  try {
    const brut = await AsyncStorage.getItem(CLE_BRIEF_HEURE);
    if (brut !== null) {
      const v = parseInt(brut, 10);
      if (Number.isInteger(v) && v >= 0 && v < 24 * 60) minutes = v;
    }
  } catch {}
  return { actif, heure: Math.floor(minutes / 60), minute: minutes % 60 };
}

export async function planifierMorningBrief() {
  const { actif, heure, minute } = await lireBriefReglages();
  if (!actif) return;

  const userId = await obtenirUserId();
  if (!userId) return;

  const [ventes, produits, creances] = await Promise.all([
    database.get("ventes").query(Q.where("user_id", userId)).fetch(),
    database.get("produits").query(Q.where("user_id", userId)).fetch(),
    database.get("creances_dettes").query(Q.where("user_id", userId)).fetch(),
  ]);
  const brief = construireMorningBrief(ventes as any[], produits as any[], creances as any[]);

  const langue = await langueUtilisateur();
  const lignes: string[] = [];
  if (brief.nbRisquesRupture > 0) lignes.push(t("brief_risques", langue)(brief.nbRisquesRupture, brief.nomsRisques.join(", ")));
  if (brief.creancesEcheance.length > 0) lignes.push(t("brief_creances", langue)(brief.creancesEcheance.length));
  lignes.push(
    t("brief_ca_hier", langue)(brief.variationHierPct !== null ? `${brief.variationHierPct > 0 ? "+" : ""}${brief.variationHierPct} %` : null)
  );
  lignes.push(
    brief.priorite.type === "stock"
      ? t("brief_priorite_stock", langue)(brief.priorite.libelle)
      : brief.priorite.type === "creance"
        ? t("brief_priorite_creance", langue)(brief.priorite.libelle)
        : brief.priorite.type === "ventes"
          ? t("brief_priorite_ventes", langue)
          : t("brief_priorite_calme", langue)
  );

  await Notifications.scheduleNotificationAsync({
    content: {
      title: t("notif_brief_titre", langue),
      body: lignes.join("\n"),
      sound: true,
      data: { ecran: "/(tabs)/dashboard" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: heure,
      minute,
    },
  });
}

export async function lireHeuresRappel(): Promise<number[]> {
  try {
    const brut = await AsyncStorage.getItem(CLE_HEURES_NOTIF);
    if (brut) {
      const heures = (JSON.parse(brut) as number[]).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23);
      if (heures.length > 0) return heures.sort((a, b) => a - b);
    }
  } catch {}
  return HEURES_DEFAUT;
}

async function estActive(cle: string): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(cle);
    return v !== "false";
  } catch {
    return true;
  }
}

export async function configurerNotifications() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("alertes", {
      name: "Alertes",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#25af93",
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") {
    ({ status } = await Notifications.requestPermissionsAsync());
  }

  if (status === "granted") {
    enregistrerTokenPush().catch(() => {});
  }
}

export type ProduitAlerte = { id: string; nom: string; quantite: number; seuil: number };
export type CreanceAlerte = { id: string; nom: string; montant: number; dateEcheance: string | null };

export async function detecterAlertes() {
  const userId = await obtenirUserId();
  if (!userId) {
    return { nbRuptures: 0, nbRetards: 0, produitsRupture: [] as ProduitAlerte[], produitsFaibles: [] as ProduitAlerte[], creancesRetard: [] as CreanceAlerte[] };
  }

  const produits = await database.get("produits").query(Q.where("user_id", userId)).fetch();
  const produitsRupture: ProduitAlerte[] = (produits as any[])
    .filter((p) => p.quantiteStock === 0)
    .map((p) => ({ id: p.id, nom: p.nom, quantite: p.quantiteStock, seuil: p.seuilAlerte }));
  const produitsFaibles: ProduitAlerte[] = (produits as any[])
    .filter((p) => p.quantiteStock > 0 && p.quantiteStock <= p.seuilAlerte)
    .map((p) => ({ id: p.id, nom: p.nom, quantite: p.quantiteStock, seuil: p.seuilAlerte }));

  const creances = await database.get("creances_dettes").query(Q.where("user_id", userId)).fetch();
  const creancesRetard: CreanceAlerte[] = (creances as any[])
    .filter((c) => c.statut !== "payee" && c.dateEcheance && parserDateSeule(c.dateEcheance) < new Date())
    .map((c) => ({ id: c.id, nom: c.personneNom, montant: c.montantRestant, dateEcheance: c.dateEcheance }));

  return {
    nbRuptures: produitsRupture.length + produitsFaibles.length,
    nbRetards: creancesRetard.length,
    produitsRupture,
    produitsFaibles,
    creancesRetard,
  };
}

async function persisterAlertes(produitsRupture: ProduitAlerte[], produitsFaibles: ProduitAlerte[], creancesRetard: CreanceAlerte[]) {
  const userId = await obtenirUserId();
  if (!userId) return;

  try {
    const TYPES = ["rupture_stock", "stock_faible", "creance_retard"];
    const { data: existantes } = await supabase
      .from("notifications")
      .select("id, type, lien")
      .eq("user_id", userId)
      .in("type", TYPES);

    const actuelles = new Map<string, string>();
    for (const p of produitsRupture) actuelles.set(`rupture_stock|/produit/${p.id}`, p.nom);
    for (const p of produitsFaibles) actuelles.set(`stock_faible|/produit/${p.id}`, p.nom);
    for (const c of creancesRetard) actuelles.set(`creance_retard|/creances/${c.id}`, c.nom);

    const dejaPresentes = new Set((existantes ?? []).map((n: any) => `${n.type}|${n.lien}`));

    const vus = new Set<string>();
    const aSupprimer: string[] = [];
    for (const n of existantes ?? []) {
      const cle = `${n.type}|${n.lien}`;
      if (!actuelles.has(cle) || vus.has(cle)) aSupprimer.push(n.id);
      else vus.add(cle);
    }
    if (aSupprimer.length > 0) {
      await supabase.from("notifications").delete().in("id", aSupprimer);
    }

    const aInserer: any[] = [];
    for (const [cle, nom] of actuelles) {
      if (dejaPresentes.has(cle)) continue;
      const [type, lien] = cle.split("|");
      aInserer.push({ user_id: userId, type, message: nom, lien, lu: false });
    }
    if (aInserer.length > 0) {
      await supabase.from("notifications").insert(aInserer);
    }
  } catch {
  }
}

const CLE_CACHE_NOTIFS = "notifications_cache";
const CLE_LUES_LOCALES = "notifications_lues_locales";

export type NotificationItem = {
  id: string;
  type: string;
  message: string;
  lu: boolean;
  created_at: string;
  lien?: string | null;
};

async function lireLuesLocales(): Promise<Set<string>> {
  try {
    const brut = await AsyncStorage.getItem(CLE_LUES_LOCALES);
    return new Set(brut ? (JSON.parse(brut) as string[]) : []);
  } catch {
    return new Set();
  }
}

export async function marquerLueLocale(id: string) {
  try {
    const lues = await lireLuesLocales();
    lues.add(id);
    await AsyncStorage.setItem(CLE_LUES_LOCALES, JSON.stringify([...lues]));
  } catch {}
}

function alertesLocales(
  detectees: Awaited<ReturnType<typeof detecterAlertes>>,
  dejaPresentes: Set<string>
): NotificationItem[] {
  const maintenant = new Date().toISOString();
  const locales: NotificationItem[] = [];
  for (const p of detectees.produitsRupture) {
    const lien = `/produit/${p.id}`;
    if (!dejaPresentes.has(`rupture_stock|${lien}`)) {
      locales.push({ id: `local|rupture_stock|${p.id}`, type: "rupture_stock", message: p.nom, lu: false, created_at: maintenant, lien });
    }
  }
  for (const p of detectees.produitsFaibles) {
    const lien = `/produit/${p.id}`;
    if (!dejaPresentes.has(`stock_faible|${lien}`)) {
      locales.push({ id: `local|stock_faible|${p.id}`, type: "stock_faible", message: p.nom, lu: false, created_at: maintenant, lien });
    }
  }
  for (const c of detectees.creancesRetard) {
    const lien = `/creances/${c.id}`;
    if (!dejaPresentes.has(`creance_retard|${lien}`)) {
      locales.push({ id: `local|creance_retard|${c.id}`, type: "creance_retard", message: c.nom, lu: false, created_at: maintenant, lien });
    }
  }
  return locales;
}

export async function chargerNotifications(): Promise<NotificationItem[]> {
  const lues = await lireLuesLocales();

  try {
    const userId = await obtenirUserId();
    if (!userId) throw new Error("pas de session");
    const { data, error } = await avecTimeout(
      supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      6000
    );
    if (!error && data) {
      await AsyncStorage.setItem(CLE_CACHE_NOTIFS, JSON.stringify(data));
      return (data as NotificationItem[]).map((n) => ({ ...n, lu: n.lu || lues.has(n.id) }));
    }
  } catch {
  }

  let cache: NotificationItem[] = [];
  try {
    cache = JSON.parse((await AsyncStorage.getItem(CLE_CACHE_NOTIFS)) ?? "[]");
  } catch {}

  const detectees = await detecterAlertes();
  const dejaPresentes = new Set(cache.map((n) => `${n.type}|${n.lien}`));
  const locales = alertesLocales(detectees, dejaPresentes);

  return [...locales, ...cache].map((n) => ({ ...n, lu: n.lu || lues.has(n.id) }));
}

export async function nombreNotificationsNonLues(): Promise<number> {
  const liste = await chargerNotifications();
  return liste.filter((n) => !n.lu).length;
}

const CLE_SEUILS_NOTIFIES = "notif_seuil_envoyes";

async function lireSeuilsNotifies(): Promise<Set<string>> {
  try {
    const brut = await AsyncStorage.getItem(CLE_SEUILS_NOTIFIES);
    return new Set(brut ? (JSON.parse(brut) as string[]) : []);
  } catch {
    return new Set();
  }
}

export async function notifierFranchissementSeuil(params: {
  produitId: string;
  nom: string;
  seuil: number;
  stockAvant: number;
  stockApres: number;
}) {
  const { produitId, nom, seuil, stockAvant, stockApres } = params;
  const notifies = await lireSeuilsNotifies();

  if (stockApres > seuil) {
    if (notifies.delete(produitId)) {
      await AsyncStorage.setItem(CLE_SEUILS_NOTIFIES, JSON.stringify([...notifies]));
    }
    return;
  }

  if (!(stockAvant > seuil && stockApres <= seuil)) return;
  if (notifies.has(produitId)) return;
  if (!(await estActive(CLE_STOCK_FAIBLE))) return;

  await configurerNotifications();
  const langue = await langueUtilisateur();
  const rupture = stockApres === 0;
  await Notifications.scheduleNotificationAsync({
    content: {
      title: t(rupture ? "notif_rupture_titre" : "notif_seuil_titre", langue),
      body: rupture ? t("notif_msg_rupture", langue)(nom) : t("notif_msg_seuil", langue)(nom, stockApres, seuil),
      sound: true,
      data: { ecran: `/produit/${produitId}` },
    },
    trigger: null, // notification immédiate
  });

  notifies.add(produitId);
  await AsyncStorage.setItem(CLE_SEUILS_NOTIFIES, JSON.stringify([...notifies]));
}

export async function verifierAlertesEtNotifier() {
  await configurerNotifications();
  const { produitsRupture, produitsFaibles, creancesRetard } = await detecterAlertes();

  const [stockActive, creanceActive] = await Promise.all([
    estActive(CLE_STOCK_FAIBLE),
    estActive(CLE_CRANCE_RETARD),
  ]);

  await persisterAlertes(produitsRupture, produitsFaibles, creancesRetard);

  await Notifications.cancelAllScheduledNotificationsAsync();

  await planifierMorningBrief().catch(() => {});

  const langue = await langueUtilisateur();

  const messages: string[] = [];
  if (stockActive && produitsFaibles.length > 0) {
    const apercu = produitsFaibles.slice(0, 3).map((p) => `${p.nom} (${p.quantite})`).join(", ");
    messages.push(
      `${t("notif_msg_stock_faible", langue)(produitsFaibles.length, apercu)}${produitsFaibles.length > 3 ? "…" : ""}`
    );
  }
  if (creanceActive && creancesRetard.length > 0) {
    const montants = await Promise.all(creancesRetard.slice(0, 3).map((c) => formaterMontantNotif(c.montant)));
    const apercu = creancesRetard.slice(0, 3).map((c, i) => `${c.nom} (${montants[i]})`).join(", ");
    messages.push(
      `${t("notif_msg_creance_retard", langue)(creancesRetard.length, apercu)}${creancesRetard.length > 3 ? "…" : ""}`
    );
  }

  if (messages.length === 0) return;

  const heures = await lireHeuresRappel();
  for (const heure of heures) {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: t("notif_alertes_titre", langue),
        body: messages.join("\n"),
        sound: true,
        data: { ecran: "/notifications" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: heure,
        minute: 0,
      },
    });
  }
}