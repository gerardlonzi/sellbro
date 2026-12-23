

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SASPAY_URL = "https://api.saspay.me/api/v1/payments/softpay/";

const PAYS: Record<string, { devise: string; reseaux: string[] }> = {
  BF: { devise: "XOF", reseaux: ["moov_bf", "orange_bf"] },
  BJ: { devise: "XOF", reseaux: ["celtiis_bj", "moov_bj", "mtn_bj"] },
  CI: { devise: "XOF", reseaux: ["moov_ci", "mtn_ci", "orange_ci", "wave_ci"] },
  ML: { devise: "XOF", reseaux: ["mobi_cash_ml", "moov_ml", "orange_ml"] },
  NE: { devise: "XOF", reseaux: ["airtel_ne"] },
  SN: { devise: "XOF", reseaux: ["freemoney_sn", "orange_sn", "wave_sn", "wizall_sn"] },
  TG: { devise: "XOF", reseaux: ["moov_tg", "togocel"] },
  GH: { devise: "GHS", reseaux: ["mtn_gh", "tigo_gh", "telecel_gh"] },
  GN: { devise: "GNF", reseaux: ["mtn_gn", "orange_gn"] },
  NG: { devise: "NGN", reseaux: ["airtel_ng", "mtn_ng", "card"] },
  SL: { devise: "SLE", reseaux: ["orange_sl", "card"] },
  GM: { devise: "GMD", reseaux: ["africell_gm", "qmoney_gm"] },

  CM: { devise: "XAF", reseaux: ["mtn_cm", "orange_cm", "card"] },
  CG: { devise: "XAF", reseaux: ["airtel_cg", "mtn_cg", "card"] },
  GA: { devise: "XAF", reseaux: ["airtel_ga", "moov_ga", "card"] },
  CF: { devise: "XAF", reseaux: ["orange_cf", "telecel_cf"] },
  TD: { devise: "XAF", reseaux: ["airtel_td", "moov_td"] },
  CD: { devise: "CDF", reseaux: ["airtel_cd", "orange_cd", "vodacom_cd"] },
  XC: { devise: "USD", reseaux: ["airtel_cd_usd", "orange_cd_usd", "vodacom_cd_usd", "card"] }, // RDC en USD

  KE: { devise: "KES", reseaux: ["mpesa_ke", "card"] },
  UG: { devise: "UGX", reseaux: ["airtel_ug", "mtn_ug", "card"] },
  TZ: { devise: "TZS", reseaux: ["airtel_tz", "halopesa_tz", "mpesa_tz", "tigo_tz", "card"] },
  RW: { devise: "RWF", reseaux: ["airtel_rw", "mtn_rw", "card"] },
  MW: { devise: "MWK", reseaux: ["airtel_mw", "tnm_mw", "card"] },
  MZ: { devise: "MZN", reseaux: ["movitel_mz", "mpesa_mz", "card"] },
  ZM: { devise: "ZMW", reseaux: ["airtel_zm", "mtn_zm", "zamtel_zm"] },
  LS: { devise: "LSL", reseaux: ["mpesa_ls", "card"] },
  ET: { devise: "ETB", reseaux: ["mpesa_et", "telebirr_et", "card"] },
  SO: { devise: "SOS", reseaux: ["waafi_so", "evc_so", "card"] },
  BI: { devise: "BIF", reseaux: ["lumicash_bi", "ecocash_bi"] },
  MG: { devise: "MGA", reseaux: ["mvola_mg", "orange_mg", "airtel_mg"] },
  ZA: { devise: "ZAR", reseaux: ["card"] },

  MA: { devise: "MAD", reseaux: ["card"] },
  DZ: { devise: "DZD", reseaux: ["card"] },
  TN: { devise: "TND", reseaux: ["card"] },
  EG: { devise: "EGP", reseaux: ["vodafone_eg", "card"] },
  AE: { devise: "AED", reseaux: ["card"] },
  SA: { devise: "SAR", reseaux: ["card"] },
  QA: { devise: "QAR", reseaux: ["card"] },

  US: { devise: "USD", reseaux: ["card"] },
  CA: { devise: "CAD", reseaux: ["card"] },
  FR: { devise: "EUR", reseaux: ["card"] },
  GB: { devise: "GBP", reseaux: ["card"] },
  BE: { devise: "EUR", reseaux: ["card"] },
  CH: { devise: "CHF", reseaux: ["card"] },
  DE: { devise: "EUR", reseaux: ["card"] },
  ES: { devise: "EUR", reseaux: ["card"] },
  IT: { devise: "EUR", reseaux: ["card"] },
  BR: { devise: "BRL", reseaux: ["card"] },
  MX: { devise: "MXN", reseaux: ["card"] },

  IN: { devise: "INR", reseaux: ["card"] },
  CN: { devise: "CNY", reseaux: ["card"] },
  JP: { devise: "JPY", reseaux: ["card"] },
  AU: { devise: "AUD", reseaux: ["card"] },
  NZ: { devise: "NZD", reseaux: ["card"] },

  XY: { devise: "USD", reseaux: ["crypto", "card"] },
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "non authentifié" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const saspayKey = Deno.env.get("SASPAY_SECRET_KEY");
    if (!saspayKey) return json({ error: "SasPay non configuré" }, 500);

    const clientUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: errAuth } = await clientUser.auth.getUser();
    if (errAuth || !user) return json({ error: "session invalide" }, 401);

    const { phone, network, country } = await req.json();
    if (!phone || typeof phone !== "string") return json({ error: "numéro requis" }, 400);
    const configPays = PAYS[country];
    if (!configPays) return json({ error: "pays non supporté" }, 400);
    if (!configPays.reseaux.includes(network)) return json({ error: "réseau invalide" }, 400);

    const supabaseAdmin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: plan } = await supabaseAdmin
      .from("plans")
      .select("prix, prix_par_devise")
      .eq("id", "premium")
      .single();
    if (!plan) return json({ error: "plan introuvable" }, 500);

    const devise = configPays.devise;
    const montant =
      devise === "XAF" ? plan.prix : plan.prix_par_devise?.[devise];
    if (!montant) {
      return json({ error: `prix non configuré pour la devise ${devise}` }, 500);
    }

    const idempotencyKey = crypto.randomUUID();
    const { data: transaction, error: errInsert } = await supabaseAdmin
      .from("payment_transactions")
      .insert({
        user_id: user.id,
        idempotency_key: idempotencyKey,
        amount: montant,
        currency: devise,
        network,
        status: "pending",
      })
      .select("id")
      .single();
    if (errInsert || !transaction) return json({ error: "création transaction impossible" }, 500);

    let firstName = "Client";
    let lastName = "Cikap";
    try {
      const { data: profil } = await supabaseAdmin
        .from("profiles")
        .select("nom_boutique")
        .eq("id", user.id)
        .single();
      const source = profil?.nom_boutique || user.user_metadata?.nom_complet || user.email?.split("@")[0] || "";
      const morceaux = source.trim().split(/\s+/).filter(Boolean);
      if (morceaux.length > 0) firstName = morceaux[0];
      if (morceaux.length > 1) lastName = morceaux.slice(1).join(" ");
    } catch {
    }

    const reponse = await fetch(SASPAY_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${saspayKey}`,
        "Idempotency-Key": idempotencyKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: Number(montant).toFixed(2),
        currency: devise,
        country,
        network,
        description: "Abonnement Cikap Pro",

        fee_charge_mode: "INCLUDED",
        customer: {
          email: user.email,
          first_name: firstName,
          last_name: lastName,
          phone: phone.trim(),
        },
      }),
    });

    const corpsSasPay = await reponse.json().catch(() => null);
    const resultat = corpsSasPay?.data ?? corpsSasPay;

    if (!reponse.ok) {
      await supabaseAdmin
        .from("payment_transactions")
        .update({ status: "failed", raw_webhook_payload: corpsSasPay, updated_at: new Date().toISOString() })
        .eq("id", transaction.id);

      return json({ error: "initiation impossible", code: corpsSasPay?.code ?? resultat?.code ?? null }, 502);
    }

    await supabaseAdmin
      .from("payment_transactions")
      .update({ saspay_transaction_id: resultat?.id ?? null, updated_at: new Date().toISOString() })
      .eq("id", transaction.id);

    return json({
      transaction_id: transaction.id,
      idempotency_key: idempotencyKey,

      checkout_url: resultat?.checkout_url ?? null,
    });
  } catch (e) {
    return json({ error: `erreur interne: ${e}` }, 500);
  }
});
