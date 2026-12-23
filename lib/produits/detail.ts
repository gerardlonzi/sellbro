/** Vente au lot OU à l'unité (ex. un casier de 12 bouteilles). Mêmes clés que la version web (champs_supplementaires). */
export type ChampsDetail = { unites_par_lot?: string; unite_gros?: string; unite_detail?: string; prix_detail?: string; reste_detail?: string };

export type InfoDetail = { parLot: number; uniteGros: string; uniteDetail: string; prixDetail: number; reste: number };

const num = (v: unknown): number | null => { const n = Number(v); return v !== undefined && v !== null && v !== "" && Number.isFinite(n) ? n : null; };

export function lireDetail(champs: Record<string, any> | null | undefined, prixVenteLot: number): InfoDetail | null {
  const n = num(champs?.unites_par_lot);
  if (!n || n < 2) return null;
  const calc = Math.ceil(prixVenteLot / n);
  const pd = num(champs?.prix_detail);
  return {
    parLot: n,
    uniteGros: String(champs?.unite_gros || ""),
    uniteDetail: String(champs?.unite_detail || ""),
    prixDetail: pd != null && pd >= 0 && pd < prixVenteLot ? pd : calc,
    reste: num(champs?.reste_detail) ?? 0,
  };
}

/** Unités disponibles à la vente à l'unité = reste du lot ouvert + lots fermés × unités par lot. */
export function disponibleDetail(d: InfoDetail, lotsEnStock: number): number {
  return d.reste + lotsEnStock * d.parLot;
}

/** Combien de lots entiers faut-il « ouvrir » pour vendre `qte` unités, et quel reste en résulte. */
export function consommerDetail(d: InfoDetail, qte: number): { lots: number; reste: number } {
  if (qte <= d.reste) return { lots: 0, reste: d.reste - qte };
  const lots = Math.ceil((qte - d.reste) / d.parLot);
  return { lots, reste: d.reste + lots * d.parLot - qte };
}
