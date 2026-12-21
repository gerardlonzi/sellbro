import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { creerVente } from "@/lib/ventes/creerVente";
import { creerAchat } from "@/lib/achats/creerAchat";
import { creerDepense } from "@/lib/depenses/creerDepense";
import { enregistrerAlias } from "./aliases";
import { enregistrerAuditScan, scanDejaEnregistre } from "./audit";
import { enregistrerPaiementCreance } from "@/lib/creances/enregistrerPaiement";
import { devinerCategorieDepense } from "./categories";
import { Langue } from "@/lib/i18n";
import { DocumentType, ExtractedDocument, LigneScannee } from "./types";

export type ChoixEnregistrement = {
  userId: string;

  document: ExtractedDocument;

  documentOriginal?: ExtractedDocument;

  typeChoisi: DocumentType;
  lignes: LigneScannee[];
  date: Date;
  clientNom?: string;
  fournisseurNom?: string;
  creanceId?: string;
  scanId?: string;

  source?: string;
  langue: Langue;
};

export type ResultatEnregistrement = "ok" | "doublon" | "rien_a_enregistrer";

async function remoteIdsParProduitId(userId: string): Promise<Map<string, string>> {
  const produits = (await database.get("produits").query(Q.where("user_id", userId)).fetch()) as any[];
  const map = new Map<string, string>();
  for (const p of produits) if (p.remoteId) map.set(p.id, p.remoteId);
  return map;
}

async function apprendreAlias(userId: string, lignes: LigneScannee[]): Promise<void> {
  for (const l of lignes) {
    if (l.ignoree || !l.produitIdChoisi || !l.rawName.trim()) continue;

    await enregistrerAlias({
      userId,
      produitId: l.produitIdChoisi,
      alias: l.rawName,
      source: "user_confirmed",
      confiance: l.match.score,
    });
  }
}

export async function enregistrerScan(choix: ChoixEnregistrement): Promise<ResultatEnregistrement> {
  const { userId, document, typeChoisi, langue } = choix;
  const reference = choix.documentOriginal ?? document;
  const lignesActives = choix.lignes.filter((l) => !l.ignoree);

  if (await scanDejaEnregistre(userId, reference)) return "doublon";

  const restant = document.remainingAmount ?? null;
  const aCredit = restant != null && restant > 0;

  if (typeChoisi === "sale") {
    if (lignesActives.length === 0) return "rien_a_enregistrer";
    await creerVente({
      userId,
      lignes: lignesActives.map((l) => ({
        produitId: l.produitIdChoisi,
        nom: l.match.matchedName && l.produitIdChoisi ? l.match.matchedName : l.rawName,
        quantite: l.quantity ?? 1,
        prixUnitaire: l.unitPrice ?? (l.totalPrice != null && l.quantity ? l.totalPrice / l.quantity : l.totalPrice ?? 0),
      })),
      clientNom: choix.clientNom ?? document.customerName ?? undefined,
      modePaiement: aCredit ? "credit" : "cash",
      montantRestantCredit: aCredit ? restant : null,
      date: choix.date,
      source: choix.source ?? "scan_facture",
    });
  } else if (typeChoisi === "purchase") {
    const lignesStock = lignesActives
      .filter((l) => l.produitIdChoisi)
      .map((l) => ({
        produitId: l.produitIdChoisi!,
        produitNom: l.match.matchedName ?? l.rawName,
        quantite: l.quantity ?? 1,
      }));

    const montant =
      document.total ??
      lignesActives.reduce((s, l) => s + (l.totalPrice ?? (l.unitPrice ?? 0) * (l.quantity ?? 1)), 0);
    if (montant <= 0 && lignesStock.length === 0) return "rien_a_enregistrer";
    await creerAchat({
      userId,
      fournisseurNom: choix.fournisseurNom ?? document.supplierName ?? undefined,
      montant,
      aCredit,
      montantRestantDette: aCredit ? restant : null,
      lignes: lignesStock.length > 0 ? lignesStock : undefined,
      description: document.invoiceNumber ? `Facture ${document.invoiceNumber}` : undefined,
      date: choix.date,
      source: choix.source ?? "scan_facture",
    });
  } else if (typeChoisi === "expense") {

    const depenses = document.expenses.length > 0
      ? document.expenses
      : document.total != null
        ? [{ rawDescription: document.notes ?? "Facture", category: null, amount: document.total }]
        : [];
    if (depenses.length === 0) return "rien_a_enregistrer";
    for (const dep of depenses) {
      if (dep.amount == null || dep.amount <= 0) continue;

      const categorie = devinerCategorieDepense(dep.category ?? dep.rawDescription, langue) ?? "autre";
      await creerDepense({
        userId,
        categorie,
        description: dep.rawDescription,
        montant: dep.amount,
        date: choix.date,
        descriptionAudit: `Dépense scannée : ${dep.rawDescription}`,
      });
    }
  } else if (typeChoisi === "payment") {
    const montant = document.paidAmount ?? document.total ?? 0;
    if (!choix.creanceId || montant <= 0) return "rien_a_enregistrer";
    const resultat = await enregistrerPaiementCreance({
      userId,
      creanceId: choix.creanceId,
      montant,
      note: document.invoiceNumber ? `Reçu ${document.invoiceNumber}` : "Paiement scanné",
    });
    if (resultat !== "ok") return "rien_a_enregistrer";
  } else {
    return "rien_a_enregistrer";
  }

  await apprendreAlias(userId, lignesActives).catch(() => {});
  await enregistrerAuditScan({
    userId,
    document: reference,
    lignes: choix.lignes,
    statut: "validee",
    scanId: choix.scanId,
    source: choix.source === "vocal" ? "vocal" : "scan",
    remoteIdsParProduitId: await remoteIdsParProduitId(userId).catch(() => new Map()),
  }).catch(() => {});

  return "ok";
}

export async function rejeterScan(userId: string, document: ExtractedDocument, lignes: LigneScannee[], scanId?: string, source?: "scan" | "vocal"): Promise<void> {
  await enregistrerAuditScan({
    userId,
    document,
    lignes,
    statut: "rejetee",
    scanId,
    source,
    remoteIdsParProduitId: await remoteIdsParProduitId(userId).catch(() => new Map()),
  }).catch(() => {});
}
