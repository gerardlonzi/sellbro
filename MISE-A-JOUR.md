# Mise à jour du 14/11 — à copier à la racine du projet (écraser)

Supprimer : app/reglages/diagnostic.tsx

À faire côté Supabase :
1. Exécuter supabase/migrations/20261114_annonces_promotions.sql (table `annonces` + durée audio).
2. Redéployer les fonctions : create-checkout (prix promo), transcrire-vocal et analyser-document (fichiers _shared/ia modifiés).

Annonces : Table Editor > annonces. Durée audio : app_config.duree_max_vocal_secondes.
