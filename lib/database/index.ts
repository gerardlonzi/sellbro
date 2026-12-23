
import { Database } from "@nozbe/watermelondb";
import SQLiteAdapter from "@nozbe/watermelondb/adapters/sqlite";
import { signalerModificationDonnees } from "@/lib/dataVersion";
import { schema } from "./schema";
import { migrations } from "./migrations";
import Produit from "./models/Produit";
import Vente from "./models/Vente";
import Achat from "./models/Achat";
import CreanceDette from "./models/CreanceDette";
import Fournisseur from "./models/Fournisseur";
import Depense from "./models/Depense";
import MouvementStock from "./models/MouvementStock";
import Facture from "./models/Facture";
import FactureLigne from "./models/FactureLigne";
import JournalActivite from "./models/JournalActivite";
import ProductAlias from "./models/ProductAlias";

const adapter = new SQLiteAdapter({ schema, migrations, jsi: false });

export const database = new Database({
  adapter,
  modelClasses: [Produit, Vente, Achat, CreanceDette, Fournisseur, Depense, MouvementStock, Facture, FactureLigne, JournalActivite, ProductAlias],
});

let minuterie: ReturnType<typeof setTimeout> | null = null;
database.experimentalSubscribe(
  ["produits", "ventes", "achats", "creances_dettes", "depenses", "fournisseurs", "mouvements_stock", "factures", "facture_lignes", "journal_activite", "product_aliases"],
  () => {
    if (minuterie) clearTimeout(minuterie);
    minuterie = setTimeout(() => signalerModificationDonnees(), 120);
  }
);
