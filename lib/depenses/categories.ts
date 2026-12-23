import { t, Langue } from "@/lib/i18n";

export const CATEGORIES_DEPENSES = ["loyer", "electricite", "transport", "salaire", "internet", "autre"];

export function libelleCategorieDepense(categorie: string, langue: Langue): string {
  if (CATEGORIES_DEPENSES.includes(categorie)) {
    return t(`depense_cat_${categorie}` as any, langue) as string;
  }
  return categorie;
}
