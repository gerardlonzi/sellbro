import * as FileSystem from "expo-file-system/legacy";
import { estImageLocale } from "./images";

const DOSSIER_CACHE = `${FileSystem.cacheDirectory}images/`;

function hachage(texte: string): string {
  let h = 5381;
  for (let i = 0; i < texte.length; i++) {
    h = ((h << 5) + h + texte.charCodeAt(i)) | 0;
  }
  return (h >>> 0).toString(16);
}

async function assurerDossier() {
  const info = await FileSystem.getInfoAsync(DOSSIER_CACHE);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DOSSIER_CACHE, { intermediates: true });
}

export function cheminCache(uri: string): string {
  return `${DOSSIER_CACHE}${hachage(uri)}.img`;
}

export async function imageDepuisCache(uri: string): Promise<string | null> {
  if (estImageLocale(uri)) return uri;
  try {
    const chemin = cheminCache(uri);
    const info = await FileSystem.getInfoAsync(chemin);
    return info.exists ? chemin : null;
  } catch {
    return null;
  }
}

export async function telechargerEnCache(uri: string): Promise<string | null> {
  if (estImageLocale(uri)) return uri;
  try {
    await assurerDossier();
    const chemin = cheminCache(uri);
    const resultat = await FileSystem.downloadAsync(uri, chemin);
    return resultat.status === 200 ? chemin : null;
  } catch {
    return null;
  }
}

export async function prechargerImages(uris: (string | null | undefined)[]): Promise<void> {
  const distantes = uris.filter((u): u is string => !!u && !estImageLocale(u));
  for (const uri of distantes) {
    try {
      const deja = await imageDepuisCache(uri);
      if (!deja) await telechargerEnCache(uri);
    } catch {
    }
  }
}
