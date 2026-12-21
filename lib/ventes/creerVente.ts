import { database } from "@/lib/database";
import { enregistrerMouvementStock } from "@/lib/stock/mouvements";
import { synchroniserPourUtilisateurCourant } from "@/lib/database/sync";
import { enregistrerActivite } from "@/lib/audit/journal";
import { lireDetail, consommerDetail } from "@/lib/produits/detail";

export async function creerVente(params: {
  userId: string;
  lignes: { produitId: string | null; nom: string; quantite: number; prixUnitaire: number; unite?: "lot" | "detail" }[];
  /** TVA ajoutée au total (ex. 19.25) ; mémorisée sur chaque ligne, le chiffre d'affaires reste hors taxe. */
  tauxTva?: number | null;
  clientNom?: string;
  clientTelephone?: string | null;
  modePaiement: "cash" | "momo" | "credit";
  dateEcheance?: string | null;
  source?: string;

  date?: Date;

  montantRestantCredit?: number | null;
}): Promise<{ venteIds: string[]; transactionId: string }> {
  const { userId, lignes } = params;
  const dateOperation = params.date ?? new Date();
  const modePaiement = params.modePaiement;
  const client = params.clientNom?.trim() ?? "";
  const clientTelephone = params.clientTelephone ?? null;
  const dateEcheance = params.dateEcheance ?? null;

  const venteIds: string[] = [];
  // Lots à retirer du stock par produit (ventes à l'unité : on ouvre un lot seulement quand il le faut)
  const lotsARetirer = new Map<string, number>();

  const transactionId = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await database.write(async () => {
    for (const ligne of lignes) {

      let prixAchatUnitaire: number | null = null;
      let lotsLigne = ligne.quantite;
      if (ligne.produitId) {
        try {
          const prod: any = await database.get("produits").find(ligne.produitId);
          prixAchatUnitaire = prod?.prixAchat ?? null;
          const d = ligne.unite === "detail" ? lireDetail(prod.champsSupplementaires, prod.prixVente) : null;
          if (d) {
            // Vente à l'unité : coût d'achat = prix du lot ÷ unités ; stock en lots + reste du lot ouvert.
            prixAchatUnitaire = prixAchatUnitaire != null ? prixAchatUnitaire / d.parLot : null;
            const reste0 = (lotsARetirer.has("reste:" + ligne.produitId) ? lotsARetirer.get("reste:" + ligne.produitId)! : d.reste);
            const r = consommerDetail({ ...d, reste: reste0 }, ligne.quantite);
            lotsLigne = r.lots;
            lotsARetirer.set("reste:" + ligne.produitId, r.reste);
          }
        } catch {}
      }
      if (ligne.produitId) lotsARetirer.set(ligne.produitId, (lotsARetirer.get(ligne.produitId) ?? 0) + lotsLigne);
      const vente = await database.get("ventes").create((v: any) => {
        v.userId = userId;
        v.produitId = ligne.produitId;
        v.produitNom = ligne.nom;
        v.quantite = ligne.quantite;
        v.prixUnitaire = ligne.prixUnitaire;
        v.clientNom = client || null;
        v.clientTelephone = clientTelephone;
        v.modePaiement = modePaiement;
        v.source = params.source ?? "manuel";
        v.donneesSupplementairesJson = JSON.stringify({ transactionId, prixAchatUnitaire, unite: ligne.unite ?? "lot", tva: params.tauxTva ?? null });
        v.creeLe = dateOperation;
        v.synchronise = false;
      });
      venteIds.push(vente.id);
    }

    if (modePaiement === "credit") {
      const totalVente = Math.round(lignes.reduce((s, l) => s + l.quantite * l.prixUnitaire, 0) * (1 + (params.tauxTva ?? 0) / 100));

      const restant = params.montantRestantCredit != null && params.montantRestantCredit >= 0
        ? Math.min(params.montantRestantCredit, totalVente)
        : totalVente;
      if (restant > 0) {
        await database.get("creances_dettes").create((c: any) => {
          c.userId = userId;
          c.type = "creance";
          c.personneNom = client;
          c.telephone = clientTelephone;
          c.montantInitial = restant;
          c.montantRestant = restant;
          c.dateEcheance = dateEcheance;
          c.statut = "en_cours";
          c.note = null;
          c.produitConcerne = null;
          c.creeLe = dateOperation;
          c.synchronise = false;
        });
      }
    }
  });

  for (const [cle, lots] of lotsARetirer) {
    if (cle.startsWith("reste:")) continue;
    const produitId = cle;
    if (lots > 0) {
      await enregistrerMouvementStock({ userId, produitId, type: "vente", quantite: -lots, raison: "Vente" });
    }
    const nouveauReste = lotsARetirer.get("reste:" + produitId);
    if (nouveauReste !== undefined) {
      try {
        const prod: any = await database.get("produits").find(produitId);
        const champs = { ...(prod.champsSupplementaires ?? {}), reste_detail: String(nouveauReste) };
        await database.write(async () => { await prod.update((x: any) => { x.champsSupplementairesJson = JSON.stringify(champs); x.synchronise = false; }); });
      } catch {}
    }
  }

  synchroniserPourUtilisateurCourant().catch(() => {});
  await enregistrerActivite("vente", "ajout", `Vente enregistrée : ${lignes.map((l) => `${l.quantite} × ${l.nom}`).join(", ")}`);

  return { venteIds, transactionId };
}
