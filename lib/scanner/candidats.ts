import { database } from "@/lib/database";
import { Q } from "@nozbe/watermelondb";
import { ProduitCandidat } from "./matching";

export async function chargerCandidatsProduits(
  userId: string,
  max = 30
): Promise<{ id: string; nom: string }[]> {
  const produits = (await database
    .get("produits")
    .query(Q.where("user_id", userId), Q.sortBy("cree_le", Q.desc))
    .fetch()) as any[];
  return produits.slice(0, max).map((p) => ({ id: p.id, nom: p.nom }));
}

export async function chargerCatalogue(userId: string): Promise<ProduitCandidat[]> {
  const produits = (await database
    .get("produits")
    .query(Q.where("user_id", userId))
    .fetch()) as any[];
  return produits.map((p) => ({
    id: p.id,
    nom: p.nom,
    prixVente: p.prixVente,
    prixAchat: p.prixAchat,
    reference: p.champsSupplementaires?.reference ?? null,
  }));
}
