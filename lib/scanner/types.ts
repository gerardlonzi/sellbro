

export type DocumentType = "sale" | "purchase" | "expense" | "payment" | "unknown";

export type ErreurAnalyse = "quota" | "reserve" | "hors_ligne" | "serveur" | "session";

export type ProblemeImage = "none" | "blurry" | "dark" | "cropped" | "not_a_document";

export interface ExtractedItem {
  rawName: string;
  quantity?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  totalPrice?: number | null;
  sku?: string | null;
  barcode?: string | null;
}

export interface ExtractedExpense {
  rawDescription: string;
  category?: string | null;
  amount?: number | null;
}

export interface ExtractedDocument {
  documentType: DocumentType;
  date?: string | null;
  invoiceNumber?: string | null;
  customerName?: string | null;
  supplierName?: string | null;
  currency?: string | null;
  subtotal?: number | null;
  tax?: number | null;
  discount?: number | null;
  total?: number | null;
  paidAmount?: number | null;
  remainingAmount?: number | null;
  items: ExtractedItem[];
  expenses: ExtractedExpense[];
  notes?: string | null;
  imageIssue?: ProblemeImage;
}

export type ResultatAnalyse =
  | { ok: true; document: ExtractedDocument; scanId?: string }
  | { ok: false; erreur: ErreurAnalyse };

export type MatchingMethod = "exact" | "barcode" | "alias" | "normalized" | "fuzzy" | "context" | "none";

export interface ProductMatch {
  productId: string | null;
  rawName: string;
  matchedName: string | null;
  score: number;
  method: MatchingMethod;

  candidats: { productId: string; nom: string; score: number }[];
}

export interface LigneScannee extends ExtractedItem {
  match: ProductMatch;

  produitIdChoisi: string | null;
  ignoree: boolean;
}

export interface AliasProduit {
  id: string;
  userId: string;
  produitId: string;
  alias: string;
  aliasNormalise: string;
  source: "user_confirmed" | "ai_suggested" | "imported" | "manual";
  confiance: number | null;
}
