import { Langue } from "@/lib/i18n";

export function formaterDateSeule(date: Date): string {
  const a = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const j = String(date.getDate()).padStart(2, "0");
  return `${a}-${m}-${j}`;
}

export function parserDateSeule(valeur: string): Date {
  const [a, m, j] = valeur.split("-").map(Number);
  return new Date(a, (m || 1) - 1, j || 1);
}

export function formaterDate(d: Date | string | number | null | undefined, langue: Langue = "fr"): string {
  if (d == null) return "—";
  const date = typeof d === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? parserDateSeule(d) : new Date(d)) : new Date(d);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(langue === "fr" ? "fr-FR" : "en-US");
}

export function formaterDateHeure(d: Date | string | number | null | undefined, langue: Langue = "fr"): string {
  if (d == null) return "—";
  const date = typeof d === "string" ? (/^\d{4}-\d{2}-\d{2}$/.test(d) ? parserDateSeule(d) : new Date(d)) : new Date(d);
  if (isNaN(date.getTime())) return "—";
  return date.toLocaleString(langue === "fr" ? "fr-FR" : "en-US");
}