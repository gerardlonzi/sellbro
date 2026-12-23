

export type VentePourBenefice = {
  quantite: number;
  prixUnitaire: number;
  produitId?: string | null;

  donneesSupplementairesJson?: string | null;
};

export type ProduitPourBenefice = { prixAchat: number | null };

export function beneficeLigne(vente: VentePourBenefice, produitsParId: Map<string, ProduitPourBenefice>): number {

  let figeAchat: number | null = null;
  try {
    const v = vente.donneesSupplementairesJson ? JSON.parse(vente.donneesSupplementairesJson)?.prixAchatUnitaire : null;
    if (typeof v === "number" && Number.isFinite(v)) figeAchat = v;
  } catch {}

  const prixAchat = figeAchat ?? (vente.produitId ? produitsParId.get(vente.produitId)?.prixAchat : null);
  if (prixAchat != null) return vente.quantite * (vente.prixUnitaire - prixAchat);
  return vente.quantite * vente.prixUnitaire * 0.3;
}

export function calculerBenefice(ventes: VentePourBenefice[], produitsParId: Map<string, ProduitPourBenefice>): number {
  return Math.round(ventes.reduce((total, v) => total + beneficeLigne(v, produitsParId), 0));
}
