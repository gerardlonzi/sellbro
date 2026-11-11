import { ExtractedDocument, ExtractedItem } from "@/lib/scanner/types";
import { ProduitCandidat, matcherProduit } from "@/lib/scanner/matching";
import { AliasProduit } from "@/lib/scanner/types";
import { normaliserLibelle } from "@/lib/scanner/normalisation";

const UNITES: Record<string, number> = {
  un: 1, une: 1, one: 1, deux: 2, two: 2, trois: 3, three: 3, quatre: 4, four: 4, cinq: 5, five: 5, six: 6, sept: 7, seven: 7,
  huit: 8, eight: 8, neuf: 9, nine: 9, dix: 10, ten: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, twenty: 20, trente: 30, thirty: 30, quarante: 40, forty: 40, cinquante: 50, fifty: 50, soixante: 60, sixty: 60,
  quatrevingt: 80, quatrevingts: 80, eighty: 80, ninety: 90,
};

function nettoyer(texte: string): string {
  return texte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9.,]+/g, " ").replace(/\s+/g, " ").trim();
}

function motsEnChiffres(texte: string): string {
  const mots = texte.split(" ");
  const sortie: string[] = [];
  let i = 0;
  while (i < mots.length) {
    const m = mots[i];
    const estNombre = (w: string | undefined) => !!w && (w in UNITES || w === "cent" || w === "cents" || w === "hundred" || w === "mille" || w === "thousand");
    if (!estNombre(m)) { sortie.push(m); i++; continue; }
    let total = 0, courant = 0, j = i;
    while (j < mots.length && (estNombre(mots[j]) || (mots[j] === "et" && estNombre(mots[j + 1])))) {
      const w = mots[j];
      if (w in UNITES) courant += UNITES[w];
      else if (w === "cent" || w === "cents" || w === "hundred") courant = (courant || 1) * 100;
      else if (w === "mille" || w === "thousand") { total += (courant || 1) * 1000; courant = 0; }
      j++;
    }
    sortie.push(String(total + courant));
    i = j;
  }
  return sortie.join(" ");
}

const NB = "(\\d+(?:[.,]\\d+)?)";
const num = (v: string) => parseFloat(v.replace(",", "."));

function extraireQuantitePrix(texte: string, nomNorm: string | null): { quantite: number | null; prix: number | null } {
  let quantite: number | null = null;
  let prix: number | null = null;

  const mPrix = texte.match(new RegExp(`(?:\\ba|\\bpour|\\bprix|\\bat|\\bfor|\\bfois|@)\\s*${NB}(?!\\s*(?:kg|g|l|sacs?|cartons?|paquets?|bouteilles?))`)) ??
    texte.match(new RegExp(`${NB}\\s*(?:fcfa|f cfa|cfa|francs?|xaf|xof|f\\b)`));
  if (mPrix) prix = num(mPrix[1]);

  if (nomNorm) {
    const esc = nomNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const avant = texte.match(new RegExp(`${NB}\\s*(?:x\\s*)?(?:kg|g|l|cl|sacs?|cartons?|paquets?|bouteilles?|boites?|pcs|pieces?)?\\s*(?:de |du |des |d )?${esc}`));
    const apres = texte.match(new RegExp(`${esc}\\s*(?:x|fois)?\\s*${NB}(?!\\s*(?:fcfa|f cfa|cfa|francs?|xaf|xof))`));
    const m = avant ?? apres;
    if (m) {
      const v = num(m[1]);
      if (!(prix != null && v === prix && !avant)) quantite = v;
    }
  }

  const tous = (texte.match(/\d+(?:[.,]\d+)?/g) ?? []).map(num).filter((n) => Number.isFinite(n) && n > 0);
  if (quantite == null) {
    const restants = tous.filter((n) => n !== prix);
    quantite = restants.length > 0 && (prix != null || restants.length > 1) ? restants[0] : null;
    if (quantite == null && prix == null && tous.length === 1) quantite = tous[0];
  }
  if (prix == null) {
    const candidats = tous.filter((n) => n !== quantite);
    prix = candidats.length > 0 ? candidats[candidats.length - 1] : null;
  }
  return { quantite, prix };
}

function extraireClient(texte: string): string | null {
  const m = texte.match(/(?:^|\s)(?:à|a|pour|chez)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\- ]{1,40})/i);
  if (!m) return null;
  const nom = m[1].replace(/\s+(francs?|fcfa|f cfa|cfa|au|le|la|les)\b.*$/i, "").trim();
  return nom.length >= 2 ? nom : null;
}

export function documentDepuisTranscription(
  texte: string,
  produits: ProduitCandidat[],
  alias: AliasProduit[] = []
): ExtractedDocument {
  const brut = texte.trim();
  const texteNorm = motsEnChiffres(nettoyer(brut));

  const items: ExtractedItem[] = [];
  const trouves = produits.filter((p) => {
    const nom = nettoyer(p.nom);
    return nom.length >= 3 && texteNorm.includes(nom);
  });

  for (const p of trouves) {
    const { quantite, prix } = extraireQuantitePrix(texteNorm, nettoyer(p.nom));
    const q = quantite ?? 1;
    items.push({
      rawName: p.nom,
      quantity: q,
      unitPrice: prix ?? p.prixVente ?? null,
      totalPrice: prix != null ? prix * q : null,
    });
  }

  if (items.length === 0) {
    const { quantite, prix } = extraireQuantitePrix(texteNorm, null);
    const q = quantite ?? 1;
    const nomLibre = texteNorm.replace(/\d+(?:[.,]\d+)?/g, " ").replace(/\b(vendu|vends|vendre|vente|de|du|des|d|a|pour|fcfa|cfa|francs?|kg|sacs?|sold|sell|of|at|for)\b/g, " ").replace(/\s+/g, " ").trim();
    const match = matcherProduit({ rawName: nomLibre || brut, quantity: q, unitPrice: prix }, produits, alias);
    items.push({
      rawName: match.matchedName ?? (nomLibre || brut),
      quantity: q,
      unitPrice: prix ?? null,
      totalPrice: prix != null ? prix * q : null,
    });
  }
  const prix = items[0]?.unitPrice ?? null;

  return {
    documentType: "sale",
    customerName: extraireClient(brut),
    currency: "XAF",
    total: items.reduce((s, i) => s + (i.totalPrice ?? (i.unitPrice ?? 0) * (i.quantity ?? 1)), 0) || prix,
    items,
    expenses: [],
    notes: brut,
  };
}
