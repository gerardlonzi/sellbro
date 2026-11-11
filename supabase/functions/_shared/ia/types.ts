

export type Capacite = "vision" | "audio";

export type EntreeImage = {
  imageBase64: string;
  typeMime: string;
  systeme: string;
  consigne: string;
  schema: unknown;
};

export type EntreeAudio = {
  octets: Uint8Array;
  typeMime: string;
  extension: string;
  langue?: "fr" | "en";
};

export interface FournisseurIA {
  id: string;
  secretEnv: string;
  modeleVisionDefaut?: string;
  modeleAudioDefaut?: string;

  analyserImage?(e: EntreeImage, cle: string, modele: string, delaiMs: number): Promise<string>;

  transcrire?(e: EntreeAudio, cle: string, modele: string, delaiMs: number): Promise<string>;

  verifierCle(cle: string): Promise<{ ok: boolean; detail: string }>;
}

export class ErreurFournisseur extends Error {
  constructor(public fournisseur: string, public statut: number | null, message: string) {
    super(`[${fournisseur}${statut ? ` ${statut}` : ""}] ${message}`);
  }
}

export async function fetchAvecDelai(fournisseur: string, url: string, init: RequestInit, delaiMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), delaiMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted) throw new ErreurFournisseur(fournisseur, null, `délai de ${delaiMs} ms dépassé`);
    throw new ErreurFournisseur(fournisseur, null, `injoignable : ${e}`);
  } finally {
    clearTimeout(minuteur);
  }
}

export function detailCle(statut: number): string {
  return statut === 401 || statut === 403 ? "Clé refusée (invalide, révoquée ou API non activée)"
    : statut === 429 ? "Crédit épuisé ou limite atteinte"
    : `Réponse inattendue (${statut})`;
}
