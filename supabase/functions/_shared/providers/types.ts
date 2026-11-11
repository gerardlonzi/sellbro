import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export type StatutPaiement = "success" | "failed" | "cancelled" | "pending";

export type ParamsSession = {
  transactionId: string;
  montant: number;
  devise: string;
  country: string;
  description: string;
  email: string | undefined;
  nom: string;
  telephone: string;
  returnUrl: string;
};

export type TransactionLue = {
  id: string;
  user_id: string;
  status: string;
  amount: number | null;
  currency: string | null;
  network: string | null;
  checkout_session_id: string | null;
  saspay_transaction_id: string | null;
  provider_reference: string | null;
};

export interface FournisseurPaiement {
  id: string;

  secretEnv: string;
  creerSession(admin: SupabaseClient, p: ParamsSession, cle: string): Promise<{ checkoutUrl: string; sessionId: string; reference?: string }>;
  verifier(admin: SupabaseClient, tx: TransactionLue, cle: string): Promise<{ statut: StatutPaiement; payload?: unknown; network?: string | null; telephone?: string | null }>;
}
