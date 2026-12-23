import { Q } from "@nozbe/watermelondb";
import { database } from "./index";
import { supabase } from "@/lib/supabase/client";
import { etatPlanActuel, rafraichirPlan } from "@/lib/plan/planStore";
import { synchroniserPreferences } from "@/lib/preferences/prefs";
import { obtenirUserId } from "@/lib/auth/userCache";
import { estEssaiActifLocal } from "@/lib/trial/deviceTrial";
import { signalerModificationDonnees } from "@/lib/dataVersion";
import { lireSuppressions, effacerSuppression } from "@/lib/sync/tombstones";
import { setEtatSync } from "@/lib/sync/syncStatus";
import { avecTimeout } from "@/lib/timeout";
import { prechargerImages } from "@/lib/storage/cacheImages";
import { estImageLocale, televerserImagesLocales } from "@/lib/storage/images";
import AsyncStorage from "@react-native-async-storage/async-storage";

async function televerserImagesProduitsEnAttente(userId: string) {
  const produits = (await database.get("produits").query(Q.where("user_id", userId)).fetch()) as any[];
  for (const p of produits) {
    try {
      const supp = JSON.parse(p.champsSupplementairesJson || "{}");
      const images: string[] = supp.images ? JSON.parse(supp.images) : [];
      if (!images.some(estImageLocale)) continue;
      const distantes = await televerserImagesLocales(images, "produits", userId);
      if (!distantes.some((u) => !estImageLocale(u))) continue;
      supp.images = JSON.stringify(distantes);
      await database.write(async () => {
        await p.update((x: any) => {
          x.champsSupplementairesJson = JSON.stringify(supp);
          x.synchronise = false;
        });
      });
    } catch {
    }
  }
}

async function prechargerToutesLesImages(userId: string) {
  const uris: string[] = [];
  try {
    const produits = await database.get("produits").query(Q.where("user_id", userId)).fetch();
    for (const p of produits as any[]) {
      const cs = p.champsSupplementaires;
      if (cs?.images) {
        try { uris.push(...JSON.parse(cs.images)); } catch {}
      }
      if (cs?.image_uri) uris.push(cs.image_uri);
    }
  } catch {}
  try {
    const logo = await AsyncStorage.getItem("boutika_logo");
    if (logo) uris.push(logo);
  } catch {}
  await prechargerImages(uris);
}

async function peutSynchroniser(): Promise<boolean> {
  let etat = etatPlanActuel();

  if (!etat.verifie) {
    await rafraichirPlan();
    etat = etatPlanActuel();
  }

  if (etat.planId !== "gratuit") return true;
  return await estEssaiActifLocal();
}

async function carteProduitsLocalVersDistant(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const tous = (await database.get("produits").query().fetch()) as any[];
  for (const p of tous) {
    if (p.remoteId) map.set(p.id, p.remoteId);
  }
  return map;
}

async function pousserTable(
  table: string,
  mapper: (e: any, cartes: CartesEnvoi) => any,
  cartes: CartesEnvoi
) {
  const collection = database.get(table);
  const nonSync = (await collection.query(Q.where("synchronise", false)).fetch()) as any[];
  for (const e of nonSync) {
    const payload = mapper(e, cartes);
    let data: any = null;
    let error: any = null;
    if (e.remoteId) {

      ({ error } = await supabase.from(table).update(payload).eq("id", e.remoteId));
      data = { id: e.remoteId };
    } else {
      ({ data, error } = await supabase.from(table).insert(payload).select("id").single());
    }
    if (!error && data) {
      await database.write(async () => {
        await e.update((x: any) => {
          x.synchronise = true;
          x.remoteId = data.id;
        });
      });
    }
  }
}

type CartesEnvoi = {
  produit: Map<string, string>;
  vente: Map<string, string>;
  facture: Map<string, string>;
};

export async function pousserDonneesLocales() {

  const suppressions = await lireSuppressions();
  for (const s of suppressions) {
    const { error } = await supabase.from(s.table).delete().eq("id", s.remoteId);
    if (!error) await effacerSuppression(s.table, s.remoteId);
  }

  const cartes: CartesEnvoi = {
    produit: await carteProduitsLocalVersDistant(),
    vente: new Map(),
    facture: new Map(),
  };

  const { data: sessionData } = await supabase.auth.getSession();
  const userIdCourant = sessionData.session?.user?.id;
  if (userIdCourant) await televerserImagesProduitsEnAttente(userIdCourant);

  await pousserTable("produits", (e) => {
    const supp = JSON.parse(e.champsSupplementairesJson || "{}");
    return {
      user_id: e.userId,
      nom: e.nom,
      prix_vente: e.prixVente,
      prix_achat: e.prixAchat,
      quantite_stock: e.quantiteStock,
      seuil_alerte: e.seuilAlerte,

      champs_supplementaires: { ...supp, categorie_nom: e.categorieNom },
    };
  }, cartes);

  const tousProduits = (await database.get("produits").query().fetch()) as any[];
  for (const p of tousProduits) if (p.remoteId) cartes.produit.set(p.id, p.remoteId);

  await pousserTable("fournisseurs", (e) => ({
    user_id: e.userId,
    nom: e.nom,
    telephone: e.telephone,
    adresse: e.adresse ?? null,
    total_achats: e.totalAchats ?? 0,
    montant_du: e.montantDu ?? 0,
    donnees_supplementaires: JSON.parse(e.donneesSupplementairesJson || "{}"),
  }), cartes);

  await pousserTable("ventes", (e, c) => {
    const supp = JSON.parse(e.donneesSupplementairesJson || "{}");
    const produitDistant = e.produitId ? c.produit.get(e.produitId) ?? null : null;
    return {
      user_id: e.userId,
      produit_id: produitDistant,
      quantite: e.quantite,
      prix_unitaire: e.prixUnitaire,
      client_nom: e.clientNom,
      client_telephone: e.clientTelephone,
      mode_paiement: e.modePaiement,
      source: e.source,
      audio_url: e.audioUrl,
      image_facture_url: e.imageFactureUrl,

      donnees_supplementaires: { ...supp, produit_nom: e.produitNom },
    };
  }, cartes);
  const tousVentes = (await database.get("ventes").query().fetch()) as any[];
  for (const v of tousVentes) if (v.remoteId) cartes.vente.set(v.id, v.remoteId);

  await pousserTable("mouvements_stock", (e, c) => ({
    user_id: e.userId,
    produit_id: e.produitId ? c.produit.get(e.produitId) ?? null : null,
    type: e.type,
    quantite: e.quantite,
    stock_avant: e.stockAvant,
    stock_apres: e.stockApres,
    raison: e.raison,
  }), cartes);

  await pousserTable("achats", (e) => ({
    user_id: e.userId,
    fournisseur_nom: e.fournisseurNom,
    description: e.description,
    montant: e.montant,
    source: e.source,
    facture_image_url: e.factureImageUrl,
    donnees_supplementaires: JSON.parse(e.donneesSupplementairesJson || "{}"),
  }), cartes);

  await pousserTable("creances_dettes", (e) => ({
    user_id: e.userId,
    type: e.type,
    personne_nom: e.personneNom,
    telephone: e.telephone,
    montant_initial: e.montantInitial,
    montant_restant: e.montantRestant,
    date_echeance: e.dateEcheance,
    statut: e.statut,
    note: e.note,
    produit_concerne: e.produitConcerne,
  }), cartes);

  await pousserTable("depenses", (e) => ({
    user_id: e.userId,
    categorie: e.categorie,
    description: e.description,
    montant: e.montant,
    donnees_supplementaires: JSON.parse(e.donneesSupplementairesJson || "{}"),
  }), cartes);

  await pousserTable("factures", (e) => ({
    user_id: e.userId,
    numero: e.numero,
    client_nom: e.clientNom,
    client_telephone: e.clientTelephone,
    sous_total: e.sousTotal,
    remise: e.remise,
    total: e.total,
    statut: e.statut,
    montant_paye: e.montantPaye,
  }), cartes);
  const tousFactures = (await database.get("factures").query().fetch()) as any[];
  for (const f of tousFactures) if (f.remoteId) cartes.facture.set(f.id, f.remoteId);

  const lignesNonSync = (await database
    .get("facture_lignes")
    .query(Q.where("remote_id", Q.eq(null)))
    .fetch()) as any[];
  for (const l of lignesNonSync) {
    const factureDistant = cartes.facture.get(l.factureId) ?? null;
    const venteDistant = l.venteId ? cartes.vente.get(l.venteId) ?? null : null;
    if (!factureDistant) continue;
    const { data, error } = await supabase.from("facture_lignes").insert({
      facture_id: factureDistant,
      vente_id: venteDistant,
      produit_nom: l.produitNom,
      quantite: l.quantite,
      prix_unitaire: l.prixUnitaire,
    }).select("id").single();
    if (!error && data) {
      await database.write(async () => {
        await l.update((x: any) => { x.remoteId = data.id; });
      });
    }
  }

  await pousserTable("journal_activite", (e) => ({
    user_id: e.userId,
    type: e.type,
    action: e.action,
    description: e.description,
  }), cartes);

  await pousserTable("product_aliases", (e, c) => ({
    user_id: e.userId,
    product_id: c.produit.get(e.produitId) ?? null,
    alias: e.alias,
    normalized_alias: e.aliasNormalise,
    source: e.source,
    confidence: e.confiance,
  }), cartes);
}

function requeteSecurisee(requete: PromiseLike<any>): Promise<{ data: any[] | null }> {
  return Promise.resolve(requete).catch((err) => {
    console.warn("Sync pull : requête échouée (table ignorée)", err);
    return { data: null };
  });
}

export async function tirerDonneesDistantes(userId: string) {
  const [produits, ventes, achats, creances, depenses, fournisseurs, mouvements, factures, factureLignes, journal, aliases] =
    await Promise.all([
      requeteSecurisee(supabase.from("produits").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("ventes").select("*").eq("user_id", userId).order("created_at", { ascending: true })),
      requeteSecurisee(supabase.from("achats").select("*").eq("user_id", userId).order("created_at", { ascending: true })),
      requeteSecurisee(supabase.from("creances_dettes").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("depenses").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("fournisseurs").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("mouvements_stock").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("factures").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("facture_lignes").select("*")),
      requeteSecurisee(supabase.from("journal_activite").select("*").eq("user_id", userId)),
      requeteSecurisee(supabase.from("product_aliases").select("*").eq("user_id", userId)),
    ]);

  const produitLocal = new Map<string, string>();
  const venteLocal = new Map<string, string>();
  const factureLocal = new Map<string, string>();

  await tirerProduits(produits.data ?? [], produitLocal);

  await tirerFournisseurs(fournisseurs.data ?? []);

  await tirerVentes(ventes.data ?? [], produitLocal, venteLocal);

  await tirerAchats(achats.data ?? []);
  await tirerCreances(creances.data ?? []);
  await tirerDepenses(depenses.data ?? []);
  await tirerMouvements(mouvements.data ?? [], produitLocal);
  await tirerFactures(factures.data ?? [], factureLocal);
  await tirerFactureLignes(factureLignes.data ?? [], factureLocal, venteLocal);
  await tirerJournal(journal.data ?? []);
  await tirerAliases(aliases.data ?? [], produitLocal);
}

async function upsertParRemoteId(
  nomTable: string,
  lignesDistantes: any[],
  mapper: (r: any) => any
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const collection = database.get(nomTable);

  const existants = (await collection.query(Q.where("remote_id", Q.notEq(null))).fetch()) as any[];
  const parRemoteId = new Map(existants.map((e: any) => [e.remoteId, e]));
  const remoteIdsVus = new Set<string>();

  let supprimesLocalement = new Set<string>();
  try {
    supprimesLocalement = new Set((await lireSuppressions()).filter((x) => x.table === nomTable).map((x) => x.remoteId));
  } catch {}

  for (const ligne of lignesDistantes) {
    if (supprimesLocalement.has(ligne.id)) { remoteIdsVus.add(ligne.id); continue; }
    const data = mapper(ligne);
    remoteIdsVus.add(ligne.id);
    const existant = parRemoteId.get(ligne.id);
    if (existant) {

      if (existant.synchronise === false) {
        map.set(ligne.id, existant.id);
        continue;
      }
      await existant.update((rec: any) => {
        Object.assign(rec, data);
      });
      map.set(ligne.id, existant.id);
    } else {
      const nouveau = await collection.create((rec: any) => Object.assign(rec, data));
      map.set(ligne.id, nouveau.id);
    }
  }

  for (const e of existants) {
    if (e.remoteId && !remoteIdsVus.has(e.remoteId)) {
      await e.destroyPermanently();
    }
  }

  return map;
}

async function remplacerTable(
  nomTable: string,
  lignesDistantes: any[],
  mapper: (r: any) => any
) {
  try {
    await database.write(async () => {
      await upsertParRemoteId(nomTable, lignesDistantes, mapper);
    });
  } catch (err) {
    console.warn(`Sync : échec de restauration de "${nomTable}" (ignoré)`, err);
  }
}

async function tirerProduits(lignes: any[], produitLocal: Map<string, string>) {
  try {
    await database.write(async () => {
      const map = await upsertParRemoteId("produits", lignes, (r) => ({
        remoteId: r.id,
        userId: r.user_id,
        categorieNom: r.champs_supplementaires?.categorie_nom ?? null,
        nom: r.nom,
        prixVente: r.prix_vente,
        prixAchat: r.prix_achat,
        quantiteStock: r.quantite_stock,
        seuilAlerte: r.seuil_alerte,
        champsSupplementairesJson: JSON.stringify(r.champs_supplementaires ?? {}),
        creeLe: new Date(r.created_at),
        synchronise: true,
      }));
      map.forEach((localId, remoteId) => produitLocal.set(remoteId, localId));
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des produits (ignoré)", err);
  }
}

async function tirerFournisseurs(lignes: any[]) {
  await remplacerTable("fournisseurs", lignes, (r) => ({
    remoteId: r.id,
    userId: r.user_id,
    nom: r.nom,
    telephone: r.telephone,
    adresse: r.adresse ?? null,
    totalAchats: r.total_achats,
    montantDu: r.montant_du,
    donneesSupplementairesJson: JSON.stringify(r.donnees_supplementaires ?? {}),
    creeLe: new Date(r.created_at),
    synchronise: true,
  }));
}

async function tirerVentes(lignes: any[], produitLocal: Map<string, string>, venteLocal: Map<string, string>) {
  try {
    await database.write(async () => {
      const map = await upsertParRemoteId("ventes", lignes, (r) => ({
        remoteId: r.id,
        userId: r.user_id,

        produitId: r.produit_id ? produitLocal.get(r.produit_id) ?? null : null,
        produitNom: r.donnees_supplementaires?.produit_nom ?? null,
        quantite: r.quantite,
        prixUnitaire: r.prix_unitaire,
        clientNom: r.client_nom,
        clientTelephone: r.client_telephone,
        modePaiement: r.mode_paiement,
        source: r.source,
        audioUrl: r.audio_url,
        imageFactureUrl: r.image_facture_url,
        donneesSupplementairesJson: JSON.stringify(r.donnees_supplementaires ?? {}),
        creeLe: new Date(r.created_at),
        synchronise: true,
      }));
      map.forEach((localId, remoteId) => venteLocal.set(remoteId, localId));
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des ventes (ignoré)", err);
  }
}

async function tirerAchats(lignes: any[]) {
  await remplacerTable("achats", lignes, (r) => ({
    remoteId: r.id,
    userId: r.user_id,
    fournisseurNom: r.fournisseur_nom,
    description: r.description,
    montant: r.montant,
    source: r.source,
    factureImageUrl: r.facture_image_url,
    donneesSupplementairesJson: JSON.stringify(r.donnees_supplementaires ?? {}),
    creeLe: new Date(r.created_at),
    synchronise: true,
  }));
}

async function tirerCreances(lignes: any[]) {
  await remplacerTable("creances_dettes", lignes, (r) => ({
    remoteId: r.id,
    userId: r.user_id,
    type: r.type,
    personneNom: r.personne_nom,
    telephone: r.telephone,
    montantInitial: r.montant_initial,
    montantRestant: r.montant_restant,
    dateEcheance: r.date_echeance,
    statut: r.statut,
    note: r.note,
    produitConcerne: r.produit_concerne,
    creeLe: new Date(r.created_at),
    synchronise: true,
  }));
}

async function tirerDepenses(lignes: any[]) {
  await remplacerTable("depenses", lignes, (r) => ({
    remoteId: r.id,
    userId: r.user_id,
    categorie: r.categorie,
    description: r.description,
    montant: r.montant,
    donneesSupplementairesJson: JSON.stringify(r.donnees_supplementaires ?? {}),
    creeLe: new Date(r.created_at),
    synchronise: true,
  }));
}

async function tirerMouvements(lignes: any[], produitLocal: Map<string, string>) {
  try {
    await database.write(async () => {
      await upsertParRemoteId("mouvements_stock", lignes, (r) => ({
        remoteId: r.id,
        userId: r.user_id,
        produitId: r.produit_id ? produitLocal.get(r.produit_id) ?? null : null,
        type: r.type,
        quantite: r.quantite,
        stockAvant: r.stock_avant,
        stockApres: r.stock_apres,
        raison: r.raison,
        creeLe: new Date(r.created_at),
        synchronise: true,
      }));
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des mouvements (ignoré)", err);
  }
}

async function tirerFactures(lignes: any[], factureLocal: Map<string, string>) {
  try {
    await database.write(async () => {
      const map = await upsertParRemoteId("factures", lignes, (r) => ({
        remoteId: r.id,
        userId: r.user_id,
        numero: r.numero,
        clientNom: r.client_nom,
        clientTelephone: r.client_telephone,
        sousTotal: r.sous_total,
        remise: r.remise,
        total: r.total,
        statut: r.statut,
        montantPaye: r.montant_paye,
        creeLe: new Date(r.created_at),
        synchronise: true,
      }));
      map.forEach((localId, remoteId) => factureLocal.set(remoteId, localId));
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des factures (ignoré)", err);
  }
}

async function tirerFactureLignes(
  lignes: any[],
  factureLocal: Map<string, string>,
  venteLocal: Map<string, string>
) {
  const collection = database.get("facture_lignes");
  try {
    await database.write(async () => {

      const existants = await collection.query().fetch();
      await Promise.all(existants.map((e: any) => e.destroyPermanently()));

      for (const r of lignes) {
        const factureIdLocal = factureLocal.get(r.facture_id);
        if (!factureIdLocal) continue;
        await collection.create((l: any) => {
          l.remoteId = r.id;
          l.factureId = factureIdLocal;
          l.venteId = r.vente_id ? venteLocal.get(r.vente_id) ?? null : null;
          l.produitNom = r.produit_nom;
          l.quantite = r.quantite;
          l.prixUnitaire = r.prix_unitaire;
        });
      }
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des lignes de facture (ignoré)", err);
  }
}

async function tirerAliases(lignes: any[], produitLocal: Map<string, string>) {
  try {
    await database.write(async () => {
      await upsertParRemoteId("product_aliases", lignes, (r) => ({
        remoteId: r.id,
        userId: r.user_id,
        produitId: r.product_id ? produitLocal.get(r.product_id) ?? "" : "",
        alias: r.alias,
        aliasNormalise: r.normalized_alias,
        source: r.source,
        confiance: r.confidence,
        creeLe: new Date(r.created_at),
        synchronise: true,
      }));
    });
  } catch (err) {
    console.warn("Sync : échec de restauration des alias produits (ignoré)", err);
  }
}

async function tirerJournal(lignes: any[]) {
  await remplacerTable("journal_activite", lignes, (r) => ({
    remoteId: r.id,
    userId: r.user_id,
    type: r.type,
    action: r.action,
    description: r.description,
    creeLe: new Date(r.created_at),
    synchronise: true,
  }));
}

let syncEnCours: Promise<void> | null = null;

const TABLES_SYNCHRONISEES = [
  "produits", "ventes", "achats", "creances_dettes", "depenses", "fournisseurs",
  "mouvements_stock", "factures", "journal_activite", "product_aliases",
];

export async function aModificationsEnAttente(): Promise<boolean> {
  try {
    if ((await lireSuppressions()).length > 0) return true;
    for (const table of TABLES_SYNCHRONISEES) {
      const n = await database.get(table).query(Q.where("synchronise", false)).fetchCount();
      if (n > 0) return true;
    }
  } catch {}
  return false;
}

const cleTiragesInitial = (userId: string) => `pull_initial_${userId}`;

export async function tirageInitialFait(userId: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(cleTiragesInitial(userId))) === "1";
  } catch {
    return false;
  }
}

export function synchroniserTout(userId: string, tirer = true): Promise<void> {
  if (syncEnCours) return syncEnCours;
  syncEnCours = executerSynchro(userId, tirer).finally(() => {
    syncEnCours = null;
  });
  return syncEnCours;
}

async function executerSynchro(userId: string, tirer: boolean) {
  setEtatSync("syncing");
  try {
    const pushAutorise = await peutSynchroniser();
    if (pushAutorise) {
      try {
        await avecTimeout(pousserDonneesLocales(), 30000);
      } catch (err) {
        console.warn("Sync : push échoué", err);
      }
    }
    if (tirer) {
      await avecTimeout(tirerDonneesDistantes(userId), 30000);
      await AsyncStorage.setItem(cleTiragesInitial(userId), "1").catch(() => {});
      synchroniserPreferences(userId).catch(() => {});
    }
    // Un simple envoi (push) ne change rien à l'écran : on ne force un rafraîchissement que si des données ont été tirées.
    if (tirer) signalerModificationDonnees();
    prechargerToutesLesImages(userId).catch(() => {});
    setEtatSync("complete");
  } catch (err) {
    setEtatSync("error");
    console.warn("Sync échouée", err);
  }
}

export async function synchroniserPourUtilisateurCourant() {
  try {
    const userId = await obtenirUserId();
    if (userId) await synchroniserTout(userId, false);
  } catch {}
}

export async function synchroniserSiNecessaire() {
  try {
    const userId = await obtenirUserId();
    if (!userId) return;
    const tirer = !(await tirageInitialFait(userId));
    if (tirer || (await aModificationsEnAttente())) await synchroniserTout(userId, tirer);
  } catch {}
}
