import { database } from "@/lib/database";
import { obtenirUserId } from "@/lib/auth/userCache";
import { signalerModificationDonnees } from "@/lib/dataVersion";

export type ActionType = "ajout" | "modification" | "suppression" | "alerte";

export async function enregistrerActivite(type: string, action: ActionType, description: string) {
  try {
    const userId = await obtenirUserId();
    if (!userId) return;
    await database.write(async () => {
      await database.get("journal_activite").create((j: any) => {
        j.userId = userId;
        j.type = type;
        j.action = action;
        j.description = description;
        j.creeLe = new Date();
        j.synchronise = false;
      });
    });
    signalerModificationDonnees();
  } catch {
  }
}