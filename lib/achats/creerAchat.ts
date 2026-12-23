import { database } from "@/lib/database";
import { enregistrerMouvementStock } from "@/lib/stock/mouvements";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";
import { enregistrerActivite } from "@/lib/audit/journal";

export async function creerAchat(params: {
  userId: string;
  fournisseurNom?: string;
  fournisseurTelephone?: string | null;
  description?: string;
  montant: number;
  aCredit?: boolean;
  dateEcheance?: string | null;
  produitId?: string | null;
  produitNom?: string | null;
  quantiteRecue?: number | null;

  lignes?: { produitId: string; produitNom: string; quantite: number }[];
  source?: string;

  date?: Date;

  montantRestantDette?: number | null;
}): Promise<void> {
  const { userId } = params;
  const dateOperation = params.date ?? new Date();
  const fournisseur = params.fournisseurNom?.trim() ?? "";
  const description = params.description?.trim() ?? "";

  await database.write(async () => {
    await database.get("achats").create((a: any) => {
      a.userId = userId;
      a.fournisseurNom = fournisseur || null;
      a.description = description || null;
      a.montant = params.montant;
      a.source = params.source ?? "manuel";
      a.donneesSupplementairesJson = "{}";
      a.creeLe = dateOperation;
      a.synchronise = false;
    });

    if (params.aCredit) {

      const restant = params.montantRestantDette != null && params.montantRestantDette >= 0
        ? Math.min(params.montantRestantDette, params.montant)
        : params.montant;
      if (restant > 0) {
        await database.get("creances_dettes").create((c: any) => {
          c.userId = userId;
          c.type = "dette";
          c.personneNom = fournisseur;
          c.telephone = params.fournisseurTelephone ?? null;
          c.montantInitial = restant;
          c.montantRestant = restant;
          c.dateEcheance = params.dateEcheance ?? null;
          c.statut = "en_cours";
          c.note = description || null;
          c.produitConcerne = params.produitNom ?? null;
          c.creeLe = dateOperation;
          c.synchronise = false;
        });
      }
    }
  });

  const lignesStock = params.lignes?.length
    ? params.lignes.map((l) => ({ produitId: l.produitId, quantite: l.quantite }))
    : params.produitId && params.quantiteRecue
      ? [{ produitId: params.produitId, quantite: params.quantiteRecue }]
      : [];
  for (const ligne of lignesStock) {
    await enregistrerMouvementStock({
      userId: userId,
      produitId: ligne.produitId,
      type: "achat",
      quantite: ligne.quantite,
      raison: fournisseur ? `Réassort — ${fournisseur}` : "Réassort",
    });
  }

  synchroniserPourUtilisateurCourant().catch(() => {});
  const libelleAchat = params.lignes?.length
    ? `Achat enregistré : ${params.lignes.map((l) => `${l.quantite} × ${l.produitNom}`).join(", ")}`
    : params.quantiteRecue && params.produitNom
      ? `Achat enregistré : ${params.quantiteRecue} × ${params.produitNom}`
      : `Achat enregistré : ${description || fournisseur || "—"}`;
  await enregistrerActivite("achat", "ajout", libelleAchat);
}
