import { chargerAlias } from "./aliases";
import { chargerCatalogue } from "./candidats";
import { decisionMatch, matcherProduit } from "./matching";
import { ExtractedDocument, LigneScannee } from "./types";

export async function preparerLignes(
  userId: string,
  document: ExtractedDocument
): Promise<LigneScannee[]> {
  const [produits, alias] = await Promise.all([
    chargerCatalogue(userId),
    chargerAlias(userId),
  ]);

  return document.items.map((item) => {
    const match = matcherProduit(item, produits, alias);
    const choisi = decisionMatch(match.score) === "inconnu" ? null : match.productId;
    let prixConnu = item.unitPrice;
    if (!(prixConnu && prixConnu > 0) && !(item.totalPrice && item.totalPrice > 0) && choisi) {
      const produit = produits.find((p) => p.id === choisi);
      const reference = document.documentType === "purchase" ? produit?.prixAchat : produit?.prixVente;
      if (reference && reference > 0) prixConnu = reference;
    }
    return {
      ...item,
      unitPrice: prixConnu,
      match,
      produitIdChoisi: choisi,
      ignoree: false,
    };
  });
}
