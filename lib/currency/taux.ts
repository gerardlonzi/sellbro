import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase/client";
import { avecTimeout } from "@/lib/timeout";

export const TAUX_DEPUIS_FCFA: Record<string, number> = {

  XAF: 1,
  XOF: 1,
  CDF: 5.0,
  GHS: 0.02202,
  GNF: 15.2,
  KES: 0.2289,
  MWK: 3.09,
  NGN: 2.2371,
  RWF: 2.6091,
  TZS: 4.6759,
  UGX: 6.4,
  ZMW: 0.04,
  ETB: 0.095,
  SLE: 0.035,
  SOS: 0.95, // Somalie (SOS)
  ZAR: 0.032,
  MAD: 0.017,
  DZD: 0.22,
  TND: 0.0052,
  EGP: 0.082,
  AOA: 1.45,
  BIF: 5.8,
  CVE: 0.17,
  KMF: 0.75,
  DJF: 0.29,
  ERN: 0.024,
  SZL: 0.032,
  GMD: 0.11,
  LSL: 0.032,
  LRD: 0.28,
  LYD: 0.0076,
  MRO: 0.060,
  MZN: 0.10,
  NAD: 0.032,
  STN: 0.0039,
  SCR: 0.018,
  SDG: 0.95,
  ZWD: 3.8,

  USD: 0.0016,
  EUR: 0.0015,
  GBP: 0.0013,
  CAD: 0.0022,
  BRL: 0.0092,
  INR: 0.134,
  CNY: 0.011,
  JPY: 0.24,
  AUD: 0.0024,
  NZD: 0.0026,
  CHF: 0.0014,
  AED: 0.0059,
  SAR: 0.0060,
  QAR: 0.0058,
  XCD: 0.0043,
  XPF: 0.18,
};

export const DEVISES_PAR_PAYS: Record<string, string> = {

  CM: "XAF", CG: "XAF", GA: "XAF", CF: "XAF", TD: "XAF", GQ: "XAF",
  BF: "XOF", BJ: "XOF", CI: "XOF", ML: "XOF", NE: "XOF", SN: "XOF", TG: "XOF", GW: "XOF",
  CD: "CDF",
  GH: "GHS",
  GN: "GNF",
  KE: "KES",
  MW: "MWK",
  NG: "NGN",
  RW: "RWF",
  TZ: "TZS",
  UG: "UGX",
  ZM: "ZMW",
  SO: "SOS", // Somalie
  ET: "ETB",
  SL: "SLE",
  MA: "MAD",
  DZ: "DZD",
  TN: "TND",
  EG: "EGP", ZA: "ZAR", AO: "AOA", BI: "BIF", CV: "CVE",
  KM: "KMF", DJ: "DJF", ER: "ERN", SZ: "SZL", GM: "GMD",
  LS: "LSL", LR: "LRD", LY: "LYD", MR: "MRU", MU: "MUR",
  MZ: "MZN", NA: "NAD", SC: "SCR", SD: "SDG", ST: "STN",
  ZW: "ZWD",

  US: "USD", CA: "CAD", BR: "BRL", MX: "MXN", AR: "ARS",
  CL: "CLP", CO: "COP", PE: "PEN", VE: "VES", UY: "UYU",
  PY: "PYG", BO: "BOB", EC: "USD", CR: "CRC", CU: "CUP",
  DO: "DOP", GT: "GTQ", HT: "HTG", HN: "HNL", NI: "NIO",
  PA: "PAB", SV: "USD", BS: "BSD", BB: "BBD", BZ: "BZD",
  DM: "XCD", GD: "XCD", GY: "GYD", JM: "JMD", KN: "XCD",
  LC: "XCD", VC: "XCD", SR: "SRD", TT: "TTD",

  FR: "EUR", DE: "EUR", ES: "EUR", IT: "EUR", PT: "EUR",
  BE: "EUR", NL: "EUR", AT: "EUR", FI: "EUR", IE: "EUR",
  GR: "EUR", CY: "EUR", EE: "EUR", LV: "EUR", LT: "EUR",
  LU: "EUR", MT: "EUR", SK: "EUR", SI: "EUR", HR: "EUR",
  GB: "GBP", CH: "CHF", NO: "NOK", DK: "DKK", SE: "SEK",
  PL: "PLN", RO: "RON", CZ: "CZK", HU: "HUF", UA: "UAH",
  RU: "RUB", BY: "BYN", MD: "MDL", BA: "BAM", RS: "RSD",
  ME: "EUR", AL: "ALL", MK: "MKD", BG: "BGN", IS: "ISK",
  MC: "EUR", SM: "EUR", VA: "EUR", AD: "EUR", LI: "CHF",

  CN: "CNY", IN: "INR", JP: "JPY", KR: "KRW", ID: "IDR",
  PK: "PKR", BD: "BDT", PH: "PHP", VN: "VND", IR: "IRR",
  TR: "TRY", TH: "THB", MM: "MMK", IQ: "IQD", SA: "SAR",
  UZ: "UZS", MY: "MYR", YE: "YER", NP: "NPR", KP: "KPW",
  LK: "LKR", KZ: "KZT", SY: "SYP", KH: "KHR", JO: "JOD",
  AZ: "AZN", AE: "AED", TJ: "TJS", IL: "ILS", LA: "LAK",
  LB: "LBP", KG: "KGS", TM: "TMT", SG: "SGD", PS: "ILS",
  KW: "KWD", OM: "OMR", QA: "QAR", BH: "BHD", TL: "USD",
  MN: "MNT", AM: "AMD", GE: "GEL", BN: "BND", BT: "BTN",
  MV: "MVR",

  AU: "AUD", NZ: "NZD", PG: "PGK", FJ: "FJD", SB: "SBD",
  VU: "VUV", WS: "WST", KI: "AUD", FM: "USD", MH: "USD",
  NR: "AUD", PW: "USD", TO: "TOP", TV: "AUD",

  XC: "USD",
  XY: "USD"
};

const CLE_CACHE = "taux_conversion_cache";

let tauxActifs: Record<string, number> = { ...TAUX_DEPUIS_FCFA };

const CLE_MAJ = "taux_conversion_maj";
const INTERVALLE_MAJ_MS = 12 * 3600 * 1000;

async function rafraichirTauxEnLigne(): Promise<void> {
  try {
    const derniere = Number((await AsyncStorage.getItem(CLE_MAJ)) ?? 0);
    if (Date.now() - derniere < INTERVALLE_MAJ_MS) return;
    const { data, error } = await avecTimeout(supabase.functions.invoke("maj-taux", { body: {} }), 8000);
    if (!error && data?.taux) {
      tauxActifs = { ...TAUX_DEPUIS_FCFA, ...data.taux };
      await AsyncStorage.setItem(CLE_CACHE, JSON.stringify(data.taux));
      await AsyncStorage.setItem(CLE_MAJ, String(Date.now()));
    }
  } catch {
  }
}

async function lireTauxConfig(): Promise<boolean> {
  try {
    const { data, error } = await avecTimeout(
      supabase.from("app_config").select("valeur").eq("cle", "taux_conversion").single(),
      5000
    );
    if (!error && data?.valeur) {
      const parses = JSON.parse(data.valeur);
      tauxActifs = { ...TAUX_DEPUIS_FCFA, ...parses };
      await AsyncStorage.setItem(CLE_CACHE, data.valeur);
      return true;
    }
  } catch {}
  return false;
}

export async function chargerTauxDepuisConfig(): Promise<void> {
  chargerMajorations().catch(() => {});
  if (await lireTauxConfig()) {

    rafraichirTauxEnLigne().catch(() => {});
    return;
  }
  const cache = await AsyncStorage.getItem(CLE_CACHE);
  if (cache) {
    try {
      tauxActifs = { ...TAUX_DEPUIS_FCFA, ...JSON.parse(cache) };
    } catch {}
  }
}

export function tauxPour(deviseCode: string): number | null {
  const t = tauxActifs[deviseCode] ?? TAUX_DEPUIS_FCFA[deviseCode];
  return typeof t === "number" && Number.isFinite(t) && t > 0 ? t : null;
}

export function convertirDepuisFcfa(montantFcfa: number, deviseCode: string): number {
  if (typeof montantFcfa !== "number" || !Number.isFinite(montantFcfa)) return 0;
  const taux = tauxPour(deviseCode);
  if (taux == null) return 0;
  return arrondirMontant(montantFcfa * taux, taux);
}

export function arrondirMontant(valeur: number, taux: number): number {
  if (taux >= 0.1) return Math.round(valeur);
  return Math.round(valeur * 100) / 100;
}

const CLE_MAJORATIONS = "majoration_prix_pays_cache";
let majorations: Record<string, number> = {};

async function chargerMajorations(): Promise<void> {
  let brut: string | null = null;
  try {
    const { data } = await avecTimeout(
      supabase.from("app_config").select("valeur").eq("cle", "majoration_prix_pays").maybeSingle(),
      5000
    );
    if (data?.valeur) {
      brut = data.valeur;
      await AsyncStorage.setItem(CLE_MAJORATIONS, data.valeur);
    }
  } catch {}
  if (!brut) brut = await AsyncStorage.getItem(CLE_MAJORATIONS);
  try {
    majorations = brut ? JSON.parse(brut) : {};
  } catch {
    majorations = {};
  }
}

export function prixAbonnementFcfa(prixFcfa: number, codePays: string): number {
  const pct = Number(majorations[codePays]);
  if (!Number.isFinite(pct)) return prixFcfa;
  return Math.max(0, Math.round(prixFcfa * (1 + pct / 100)));
}
