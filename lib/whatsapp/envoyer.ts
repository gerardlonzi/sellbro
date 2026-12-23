import { Linking, Platform } from "react-native";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";

/** Garde uniquement les chiffres : « +237 6 73 25 90 41 » → « 237673259041 ». */
export function numeroWhatsapp(telephone: string): string {
  return telephone.replace(/[^0-9]/g, "");
}

/** Reçu en texte : le message arrive lisible dans le chat même sans pièce jointe. */
export function texteRecu(params: { boutique?: string | null; client?: string | null; lignes: { nom: string; quantite: number; prixUnitaire: number }[]; total: number; devise?: string }): string {
  const d = params.devise ?? "F";
  const l = params.lignes.map((x) => `• ${x.nom} × ${x.quantite} = ${((x.quantite || 0) * (x.prixUnitaire || 0)).toLocaleString("fr-FR")} ${d}`);
  return [params.boutique ? `*${params.boutique}*` : null, params.client ? `Client : ${params.client}` : null, ...l, `*Total : ${(params.total || 0).toLocaleString("fr-FR")} ${d}*`].filter(Boolean).join("\n");
}

/**
 * Ouvre DIRECTEMENT la conversation WhatsApp du client (numéro déjà renseigné).
 * - Android : envoie le PDF dans ce chat précis (intent avec `jid`) ; il ne reste qu'à appuyer sur « Envoyer ».
 * - Sinon (iOS, WhatsApp absent, échec) : ouvre le chat via wa.me avec le message prérempli ; le PDF reste partageable après.
 * Retourne true si un chat a pu être ouvert.
 */
export async function envoyerSurWhatsapp(params: { telephone: string; message: string; pdfUri?: string | null }): Promise<boolean> {
  const numero = numeroWhatsapp(params.telephone);
  if (!numero) return false;

  if (Platform.OS === "android" && params.pdfUri) {
    try {
      const IntentLauncher = await import("expo-intent-launcher");
      const contenu = await FileSystem.getContentUriAsync(params.pdfUri);
      for (const paquet of ["com.whatsapp", "com.whatsapp.w4b"]) {
        try {
          await IntentLauncher.startActivityAsync("android.intent.action.SEND", {
            type: "application/pdf",
            packageName: paquet,
            flags: 1,
            extra: {
              "android.intent.extra.STREAM": contenu,
              "android.intent.extra.TEXT": params.message,
              jid: `${numero}@s.whatsapp.net`,
            },
          });
          return true;
        } catch {}
      }
    } catch {}
  }

  const ouvert = await Linking.openURL(`https://wa.me/${numero}?text=${encodeURIComponent(params.message)}`).then(() => true, () => false);
  if (ouvert && params.pdfUri && Platform.OS !== "android" && (await Sharing.isAvailableAsync())) {
    // iOS : WhatsApp n'accepte pas de pièce jointe via lien ; on propose le PDF juste après.
    setTimeout(() => { Sharing.shareAsync(params.pdfUri!, { mimeType: "application/pdf" }).catch(() => {}); }, 1500);
  }
  return ouvert;
}
