import { enregistrerSuppression } from "@/lib/sync/tombstones";

export async function supprimerEnregistrement(table: string, enreg: any): Promise<void> {
  if (enreg.remoteId) {
    await enregistrerSuppression(table, enreg.remoteId);
  }
  await enreg.destroyPermanently();
}