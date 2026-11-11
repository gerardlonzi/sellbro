

import { EntreeAudio, ErreurFournisseur, FournisseurIA, detailCle, fetchAvecDelai } from "./types.ts";

const BASE = "https://api.groq.com/openai/v1";

export const groq: FournisseurIA = {
  id: "groq",
  secretEnv: "GROQ_API_KEY",
  modeleAudioDefaut: "whisper-large-v3-turbo",

  async transcrire(e: EntreeAudio, cle, modele, delaiMs) {
    const fd = new FormData();
    fd.append("file", new Blob([e.octets as unknown as BlobPart], { type: e.typeMime }), `audio.${e.extension}`);
    fd.append("model", modele);
    fd.append("response_format", "json");
    fd.append("temperature", "0");
    if (e.langue) fd.append("language", e.langue);
    const r = await fetchAvecDelai("groq", `${BASE}/audio/transcriptions`, {
      method: "POST", headers: { Authorization: `Bearer ${cle}` }, body: fd,
    }, delaiMs);
    if (!r.ok) throw new ErreurFournisseur("groq", r.status, (await r.text()).slice(0, 300));
    const texte = (await r.json())?.text;
    return typeof texte === "string" ? texte.trim() : "";
  },

  async verifierCle(cle) {
    const r = await fetch(`${BASE}/models`, { headers: { Authorization: `Bearer ${cle}` } });
    return { ok: r.ok, detail: r.ok ? "Clé valide" : detailCle(r.status) };
  },
};
