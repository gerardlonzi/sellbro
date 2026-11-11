
import { EntreeAudio, EntreeImage, ErreurFournisseur, FournisseurIA, detailCle, fetchAvecDelai } from "./types.ts";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const MODELES_REPLI = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-2.5-flash"];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function generer(modele: string, cle: string, corps: unknown, delaiMs: number): Promise<string> {
  const appeler = (m: string, c: unknown) => fetchAvecDelai("gemini", `${BASE}/${encodeURIComponent(m)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": cle, "Content-Type": "application/json" },
    body: JSON.stringify(c),
  }, delaiMs);

  const modeles = [modele, ...MODELES_REPLI.filter((m) => m !== modele)];
  let r!: Response;
  let derniereErreur: ErreurFournisseur | null = null;
  for (let i = 0; i < modeles.length; i++) {
    const m = modeles[i];
    let c: any = corps;
    r = await appeler(m, c);

    if (!r.ok && r.status === 400) {
      const detail = await r.text();
      if (/think/i.test(detail) && c?.generationConfig?.thinkingConfig) {
        const { thinkingConfig: _t, ...gc } = c.generationConfig;
        c = { ...c, generationConfig: gc };
        r = await appeler(m, c);
      } else {
        throw new ErreurFournisseur("gemini", 400, detail.slice(0, 300));
      }
    }

    if (!r.ok && (r.status === 503 || r.status === 429)) {
      await pause(1500);
      r = await appeler(m, c);
    }
    if (r.ok) break;
    const texte = (await r.text()).slice(0, 300);
    derniereErreur = new ErreurFournisseur("gemini", r.status, `${m} : ${texte}`);

    if (![503, 429, 404].includes(r.status)) throw derniereErreur;
  }
  if (!r.ok) throw derniereErreur ?? new ErreurFournisseur("gemini", r.status, "échec");
  const json = await r.json();
  const parties = json?.candidates?.[0]?.content?.parts;
  const texte = Array.isArray(parties) ? parties.map((p: any) => p?.text ?? "").join("") : "";
  if (!texte) {
    const raison = json?.promptFeedback?.blockReason ?? json?.candidates?.[0]?.finishReason ?? "réponse vide";
    throw new ErreurFournisseur("gemini", null, String(raison));
  }
  return texte;
}

export const gemini: FournisseurIA = {
  id: "gemini",
  secretEnv: "GEMINI_API_KEY",
  modeleVisionDefaut: "gemini-3.5-flash-lite",
  modeleAudioDefaut: "gemini-3.5-flash-lite",

  analyserImage(e: EntreeImage, cle, modele, delaiMs) {
    return generer(modele, cle, {
      systemInstruction: { parts: [{ text: e.systeme }] },
      contents: [{ role: "user", parts: [
        { text: `${e.consigne}\n\nRéponds UNIQUEMENT avec un objet JSON valide respectant ce schéma :\n${JSON.stringify(e.schema)}` },
        { inline_data: { mime_type: e.typeMime, data: e.imageBase64 } },
      ] }],
      generationConfig: {  responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "low" } },
    }, delaiMs);
  },

  async transcrire(e: EntreeAudio, cle, modele, delaiMs) {

    const mime = e.typeMime === "audio/m4a" || e.typeMime === "audio/x-m4a" ? "audio/mp4" : e.typeMime;
    let binaire = "";
    for (let i = 0; i < e.octets.length; i += 0x8000) binaire += String.fromCharCode(...e.octets.subarray(i, i + 0x8000));
    const langue = e.langue === "en" ? "l'anglais" : "le français";
    const texte = await generer(modele, cle, {
      contents: [{ role: "user", parts: [
        { text: `Transcris fidèlement cet enregistrement : un commerçant dicte une vente en ${langue} (produits, quantités, prix, nom du client). Réponds UNIQUEMENT avec la transcription, sans commentaire. S'il n'y a aucune parole, réponds avec une chaîne vide.` },
        { inline_data: { mime_type: mime, data: btoa(binaire) } },
      ] }],
      generationConfig: { thinkingConfig: { thinkingLevel: "low" }},
    }, delaiMs);
    return texte.trim();
  },

  async verifierCle(cle) {
    const r = await fetch(`${BASE}?pageSize=1`, { headers: { "x-goog-api-key": cle } });
    return { ok: r.ok, detail: r.ok ? "Clé valide" : detailCle(r.status) };
  },
};
