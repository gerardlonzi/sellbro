import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chaineIA } from "./ia/index.ts";

export type LigneVocale = {
  nom: string;
  quantite: number | null;
  unite: string | null;
  prixUnitaire: number | null;
  prixTotal: number | null;
};

export type VenteStructuree = {
  items: LigneVocale[];
  client: string | null;
  totalGlobal: number | null;
};

const PROMPT_SYSTEME = `Tu transformes la phrase dictée par un commerçant africain (français, anglais, parfois mélangé ou familier) en lignes de vente structurées.

Ta SEULE mission : extraire ce qui a été dit. Tu n'inventes rien.

Règles :
- Une ligne par produit cité. Le séparateur peut être n'importe quel mot ou une simple pause (« et », « puis », « ensuite », « avec », une virgule, « and »…).
- nom : le nom du produit seul, tel que dit, sans quantité, sans unité, sans mot de liaison (« 2 cartons de cubes » → nom "cubes", unite "cartons").
- quantite : nombre. Convertis TOUS les nombres, quelle que soit la façon de les dire : chiffres, lettres, « quatre-vingt-dix » = 90, « une douzaine » = 12, « demi » = 0.5, « deux cent cinquante » = 250, « trois et demi » = 3.5, « 10 mille » = 10000. Si aucune quantité n'est dite : 1.
- unite : l'unité dite (sac, carton, kg, litre, bidon, paquet, fagot, régime, tine, paire…), ou null.
- Prix d'une ligne :
  - si le prix est dit par unité (« chacun », « l'unité », « le sac », « la pièce », « each », « per… ») → prixUnitaire.
  - sinon, un prix attaché à une ligne est le prix TOTAL de cette ligne → prixTotal. Exemple : « 2 sacs de sel à 10 000 » → prixTotal 10000.
  - ne remplis jamais les deux, ne calcule jamais l'autre. Si aucun prix n'est dit pour la ligne : null pour les deux.
- Un seul montant « au total / en tout » pour toute la vente, non rattaché à une ligne → totalGlobal.
- client : prénom ou nom du client s'il est dit (« pour Awa », « à Paul », « chez Mama Ngo »), sinon null. Ne prends jamais un produit, une unité ou un mot de liaison pour un client.
- Montants en nombres, sans symbole ni séparateur. Ne corrige pas l'orthographe des noms de produits. Une liste de produits connus du commerçant peut t'aider à reconnaître un mot mal transcrit : si un mot ressemble clairement à l'un d'eux, utilise ce nom, sinon garde le mot tel quel.

Réponds UNIQUEMENT par un objet JSON :
{"items":[{"nom":"","quantite":1,"unite":null,"prixUnitaire":null,"prixTotal":null}],"client":null,"totalGlobal":null}`;

const nombre = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

function assainir(brut: any): VenteStructuree | null {
  if (!brut || !Array.isArray(brut.items)) return null;
  const items: LigneVocale[] = [];
  for (const l of brut.items.slice(0, 40)) {
    const nom = typeof l?.nom === "string" ? l.nom.trim().slice(0, 80) : "";
    if (!nom) continue;
    const quantite = nombre(l.quantite);
    const prixUnitaire = nombre(l.prixUnitaire);
    const prixTotal = prixUnitaire != null ? null : nombre(l.prixTotal);
    items.push({
      nom,
      quantite: quantite && quantite > 0 ? quantite : 1,
      unite: typeof l?.unite === "string" && l.unite.trim() ? l.unite.trim().slice(0, 20) : null,
      prixUnitaire,
      prixTotal,
    });
  }
  if (items.length === 0) return null;
  const client = typeof brut.client === "string" && brut.client.trim() ? brut.client.trim().slice(0, 60) : null;
  return { items, client, totalGlobal: nombre(brut.totalGlobal) };
}

export async function structurerVente(
  admin: SupabaseClient,
  texte: string,
  langue: "fr" | "en" | undefined,
  produits: string[]
): Promise<VenteStructuree | null> {
  const chaine = (await chaineIA(admin, "vision")).filter((c) => c.fournisseur.structurerTexte);
  if (chaine.length === 0) return null;

  const noms = produits.filter((p) => typeof p === "string" && p.trim()).slice(0, 80).map((p) => p.trim().slice(0, 60));
  const consigne = `Langue principale : ${langue === "en" ? "anglais" : "français"}.\n${
    noms.length ? `Produits connus du commerçant :\n${noms.map((n) => `- ${n}`).join("\n")}\n\n` : ""
  }Phrase dictée :\n"""${texte.slice(0, 1500)}"""`;

  for (const c of chaine) {
    try {
      const modele = c.fournisseur.modeleTexteDefaut ?? c.modele;
      const reponse = await c.fournisseur.structurerTexte!(
        { systeme: PROMPT_SYSTEME, consigne },
        c.cle,
        modele,
        Math.min(c.delaiMs, 15000)
      );
      const nettoye = reponse.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
      const resultat = assainir(JSON.parse(nettoye));
      if (resultat) return resultat;
    } catch (e) {
      console.error(`structurerVente ${c.fournisseur.id}`, String(e).slice(0, 300));
    }
  }
  return null;
}
