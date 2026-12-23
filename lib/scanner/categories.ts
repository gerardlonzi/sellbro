import { CATEGORIES_DEPENSES } from "@/lib/depenses/categories";
import { normaliserLibelle } from "./normalisation";
import { Langue, t } from "@/lib/i18n";

export function devinerCategorieDepense(brut: string | null | undefined, langue: Langue): string | null {
  if (!brut?.trim()) return null;
  const norm = normaliserLibelle(brut);
  if (!norm) return null;

  for (const cle of CATEGORIES_DEPENSES) {
    if (normaliserLibelle(cle) === norm) return cle;

    for (const l of ["fr", "en"] as Langue[]) {
      const libelle = t(`depense_cat_${cle}` as any, l);
      if (typeof libelle === "string" && normaliserLibelle(libelle) === norm) return cle;
    }
  }

  for (const cle of CATEGORIES_DEPENSES) {
    for (const l of ["fr", "en"] as Langue[]) {
      const libelle = t(`depense_cat_${cle}` as any, l);
      if (typeof libelle === "string") {
        const normLib = normaliserLibelle(libelle);
        if (normLib.length > 2 && norm.includes(normLib)) return cle;
      }
    }
  }
  return null;
}
