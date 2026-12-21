/** Première image d'un produit (champs supplémentaires), ou null. */
export function imageDuProduit(produit: any): string | null {
  if (!produit) return null;
  let supp: any = {};
  try { supp = JSON.parse(produit.champsSupplementairesJson || "{}"); } catch {}
  let image: string | null = supp.image_uri ?? null;
  if (supp.images) {
    try { image = JSON.parse(supp.images)[0] ?? image; } catch {}
  }
  return image;
}
