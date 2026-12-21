# Modifications du 15/12/2026 (mobile)

À faire dans l'ordre :
1. Supabase › SQL Editor : exécuter `supabase/migrations/20261215_ia_separation_nettoyage_retention.sql`
2. Redéployer l'edge function `analyser-document` (elle compte maintenant uniquement source = 'scan').
3. `npm install` (nouvelle dépendance minuscule : expo-intent-launcher) puis rebuild de l'APK (module natif → nouveau build, pas une simple mise à jour OTA).

Réglages IA du plan gratuit (SQL) :
  update plans set quota_scan = 5, quota_vocal = 0 where id = 'gratuit';   -- 0 = désactivé

Durées de purge (jours, 0 = jamais) :
  update app_config set valeur = '7' where cle = 'retention_mouvements_jours';
  update app_config set valeur = '7' where cle = 'retention_activite_jours';
