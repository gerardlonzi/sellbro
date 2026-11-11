

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export async function activerAbonnement(
  supabaseAdmin: SupabaseClient,
  params: {
    transactionId: string;
    userId: string;
    phone: string | null;
    network: string | null;
    payload?: unknown;
  }
): Promise<void> {
  const { transactionId, userId, phone, network, payload } = params;

  const { data: dejaActive } = await supabaseAdmin
    .from("abonnements").select("id").eq("reference_transaction", transactionId).limit(1).maybeSingle();
  if (dejaActive) {
    await supabaseAdmin.from("payment_transactions")
      .update({ status: "success", updated_at: new Date().toISOString() }).eq("id", transactionId);
    return;
  }

  const { data: tx, error: errTx } = await supabaseAdmin
    .from("payment_transactions")
    .update({
      status: "success",
      raw_webhook_payload: payload ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", transactionId)
    .select("amount, plan_id")
    .single();
  if (errTx) throw new Error(`transaction non mise à jour: ${errTx.message}`);

  const planId = tx?.plan_id === "starter" ? "starter" : "premium";

  const { data: abo, error: errLecture } = await supabaseAdmin
    .from("abonnements")
    .select("id, date_expiration")
    .eq("user_id", userId)
    .order("date_expiration", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errLecture) throw new Error(`lecture abonnement: ${errLecture.message}`);

  const maintenant = new Date();
  const base =
    abo?.date_expiration && new Date(abo.date_expiration) > maintenant
      ? new Date(abo.date_expiration)
      : maintenant;
  const expiration = new Date(base);
  expiration.setMonth(expiration.getMonth() + 1);

  const champs = {
    statut: "actif",
    date_expiration: expiration.toISOString(),
    moyen_paiement: network ?? null,
    montant_paye: tx?.amount != null ? Number(tx.amount) : null,
    reference_transaction: transactionId,

    plan_id: planId,
  };

  if (abo) {
    const { error } = await supabaseAdmin.from("abonnements").update(champs).eq("id", abo.id);
    if (error) throw new Error(`abonnement non prolongé: ${error.message}`);
  } else {
    const { error } = await supabaseAdmin.from("abonnements").insert({
      user_id: userId,
      date_debut: maintenant.toISOString(),
      ...champs,
    });
    if (error) throw new Error(`abonnement non créé: ${error.message}`);
  }

  console.log(`abonnement activé: user=${userId} plan=${planId} transaction=${transactionId} expiration=${expiration.toISOString()}`);
}
