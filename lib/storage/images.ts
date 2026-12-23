import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import { Image } from "react-native";

export function estImageLocale(uri: string): boolean {
  return !uri.startsWith("http://") && !uri.startsWith("https://");
}

const TAILLE_MAX_OCTETS = 500 * 1024;
const PALIERS: { largeur: number; qualite: number }[] = [
  { largeur: 1600, qualite: 0.7 },
  { largeur: 1280, qualite: 0.6 },
  { largeur: 1024, qualite: 0.5 },
  { largeur: 800, qualite: 0.4 },
  { largeur: 640, qualite: 0.3 },
  { largeur: 480, qualite: 0.25 },
];

const CLOUD_NAME = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const UPLOAD_PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

function tailleImage(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null)
    );
  });
}

async function octetsFichier(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return info.exists && "size" in info ? info.size : 0;
  } catch {
    return 0;
  }
}

async function versFichier(uri: string): Promise<string> {
  if (!uri.startsWith("data:")) return uri;
  const [entete, donnees] = uri.split(",", 2);
  const ext = entete.includes("png") ? "png" : "jpg";
  const chemin = `${FileSystem.cacheDirectory}cikap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
  await FileSystem.writeAsStringAsync(chemin, donnees, { encoding: FileSystem.EncodingType.Base64 });
  return chemin;
}

export async function compresserImage(uri: string): Promise<string> {
  try {
    const source = await versFichier(uri);
    const taille = await tailleImage(source);
    const estPng = source.split("?")[0].toLowerCase().endsWith(".png");
    let dernier = source;
    for (const palier of PALIERS) {
      const actions = taille && taille.width > palier.largeur ? [{ resize: { width: palier.largeur } }] : [];
      const resultat = await ImageManipulator.manipulateAsync(source, actions, {
        compress: palier.qualite,
        format: estPng && palier === PALIERS[0] ? ImageManipulator.SaveFormat.PNG : ImageManipulator.SaveFormat.JPEG,
      });
      dernier = resultat.uri;
      const octets = await octetsFichier(dernier);
      if (octets > 0 && octets <= TAILLE_MAX_OCTETS) return dernier;
    }
    return dernier;
  } catch {
    return uri;
  }
}

export async function televerserImage(uri: string, dossier: "produits" | "logos", userId: string): Promise<string | null> {
  if (!estImageLocale(uri)) return uri;
  if (!CLOUD_NAME || !UPLOAD_PRESET) return null;
  try {
    const fichier = await compresserImage(uri);
    const extension = fichier.split("?")[0].toLowerCase().endsWith(".png") ? "png" : "jpg";
    const formulaire = new FormData();
    formulaire.append("file", { uri: fichier, type: extension === "png" ? "image/png" : "image/jpeg", name: `image.${extension}` } as any);
    formulaire.append("upload_preset", UPLOAD_PRESET);
    formulaire.append("folder", `cikap/${dossier}/${userId}`);
    const reponse = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: "POST", body: formulaire });
    if (!reponse.ok) return null;
    const json = await reponse.json();
    return typeof json.secure_url === "string" ? json.secure_url : null;
  } catch {
    return null;
  }
}

export async function televerserImagesLocales(uris: string[], dossier: "produits" | "logos", userId: string): Promise<string[]> {
  const resultat: string[] = [];
  for (const uri of uris) {
    const url = await televerserImage(uri, dossier, userId);
    resultat.push(url ?? uri);
  }
  return resultat;
}
