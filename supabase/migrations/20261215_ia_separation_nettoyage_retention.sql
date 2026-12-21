-- Cikap — 15/12/2026
-- 1) Scan et vocal ont enfin chacun LEUR quota (une dictée ne consomme plus un scan).
-- 2) Plan gratuit : vous décidez, par plan, si scan et/ou vocal sont permis et combien par mois.
-- 3) Nettoyage prudent des colonnes / clés de configuration qui ne commandent plus rien.
-- 4) Purge automatique de l'historique (mouvements de stock, journal d'activité).
-- Ré-exécutable sans risque. À lancer dans Supabase › SQL Editor.

-- ═══ 1) Quota séparé scan / vocal ═══════════════════════════════════════════════════════════════════════════
-- Cause du bug : après une dictée validée, l'app enregistrait une ligne `document_scans` (journal d'audit), et le
-- compteur de scans comptait TOUTES les lignes. On marque maintenant l'origine de chaque ligne.
alter table public.document_scans add column if not exists source text not null default 'scan';
alter table public.document_scans drop constraint if exists document_scans_source_check;
alter table public.document_scans add constraint document_scans_source_check check (source in ('scan', 'vocal'));
create index if not exists document_scans_user_source_idx on public.document_scans (user_id, source, created_at desc);

-- Les lignes issues d'une dictée ne portaient aucun marqueur : on les retrouve par le type « vente » créé sans image
-- n'étant pas déterminable à coup sûr, on ne touche pas à l'historique ; seul le mois en cours peut être légèrement
-- surévalué jusqu'au 1er du mois prochain. Pour remettre à zéro le compteur d'un utilisateur précis :
--   update public.document_scans set status = 'echouee' where user_id = '<id>' and created_at >= date_trunc('month', now());

create or replace function public.mon_usage_ia()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  pid text;
  debut timestamptz := date_trunc('month', now());
  q_scan integer; q_vocal integer; n_scan integer; n_vocal integer;
begin
  if uid is null then return null; end if;

  select plan_id into pid from plan_utilisateur where user_id = uid;
  pid := coalesce(pid, 'gratuit');
  if pid = 'gratuit' and exists (select 1 from essais_gratuits where user_id = uid and date_fin > now()) then
    pid := 'premium';
  end if;

  select quota_scan, quota_vocal into q_scan, q_vocal from plans where id = pid;

  select count(*) into n_scan from document_scans
    where user_id = uid and source = 'scan' and status <> 'echouee' and created_at >= debut;
  select count(*) into n_vocal from ia_appels_log
    where user_id = uid and capacite = 'audio' and ok = true and created_at >= debut;

  return json_build_object('plan_id', pid, 'quota_scan', coalesce(q_scan, 0), 'quota_vocal', coalesce(q_vocal, 0),
                           'scans_utilises', n_scan, 'vocaux_utilises', n_vocal);
end;
$$;
revoke all on function public.mon_usage_ia() from public;
grant execute on function public.mon_usage_ia() to authenticated;

-- ═══ 2) Le plan GRATUIT décide de l'IA — c'est vous qui réglez ══════════════════════════════════════════════
-- quota = 0  → la fonction est désactivée pour ce plan ;  quota > 0 → autorisée, avec ce nombre d'utilisations / mois.
-- Exemples (à adapter, rien n'est modifié ici) :
--   update public.plans set quota_scan = 5, quota_vocal = 0  where id = 'gratuit';   -- 5 scans/mois, pas de vocal
--   update public.plans set quota_scan = 0, quota_vocal = 10 where id = 'gratuit';   -- 10 vocaux/mois, pas de scan
--   update public.plans set quota_scan = 5, quota_vocal = 10 where id = 'gratuit';   -- les deux
--   update public.plans set quota_scan = 0, quota_vocal = 0  where id = 'gratuit';   -- ni l'un ni l'autre
select id, nom, quota_scan, quota_vocal from public.plans order by ordre_affichage;

-- ═══ 3) Nettoyage prudent ═══════════════════════════════════════════════════════════════════════════════════
-- 3a) Colonnes de `plans` que ni l'application mobile ni le web ne lisent plus (la durée d'essai vit dans
--     app_config.duree_essai_jours). Les autres colonnes (…_actif, historique_jours, sauvegarde_cloud, support_prioritaire,
--     ordre_affichage) sont encore lues par le web : elles sont conservées.
do $$
declare c text;
begin
  foreach c in array array['duree_essai_jours', 'est_essai_gratuit'] loop
    begin
      execute format('alter table public.plans drop column if exists %I', c);
    exception when others then
      raise notice 'Colonne plans.% conservée (encore utilisée par un objet de la base) : %', c, sqlerrm;
    end;
  end loop;
end $$;

-- 3b) Clés d'app_config qui ne commandent rien : supprimées SEULEMENT si aucune fonction SQL ne les cite.
--     (Les clés secrètes ne doivent JAMAIS être dans une table lisible : elles vont dans Edge Functions › Secrets.)
do $$
declare k text;
begin
  foreach k in array array['ai_features_enabled', 'openai_api_key', 'google_vision_api_key', 'duree_max_vocal_secondes', 'mode_paiement_actif', 'max_comptes_par_appareil'] loop
    if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc ilike '%' || k || '%') then
      delete from public.app_config where cle = k;
    else
      raise notice 'Clé app_config % conservée : une fonction SQL la référence.', k;
    end if;
  end loop;
end $$;
-- Clés réellement utilisées : duree_essai_jours, taux_conversion, majoration_prix_pays (+ celles ajoutées ci-dessous).
select cle, left(valeur, 60) as valeur, type from public.app_config order by cle;

-- 3c) Table `promotions` (remplacée par `annonces`) : supprimée seulement si elle est VIDE.
do $$
begin
  if to_regclass('public.promotions') is not null then
    if (select count(*) from public.promotions) = 0 then drop table public.promotions;
    else raise notice 'Table promotions conservée : elle contient des lignes.'; end if;
  end if;
end $$;

-- 3d) Diagnostics en lecture seule (doublons de politiques RLS / index) : voir 20261212_remises_plans_nettoyage.sql (5a, 5b).

-- ═══ 4) Purge automatique de l'historique ═══════════════════════════════════════════════════════════════════
-- Durées (en jours) modifiables à tout moment dans app_config ; 0 = ne jamais purger.
insert into public.app_config (cle, valeur, type) values
  ('retention_mouvements_jours', '30', 'number'),
  ('retention_activite_jours',   '7',  'number')
on conflict (cle) do nothing;
--   update public.app_config set valeur = '7' where cle = 'retention_mouvements_jours';   -- ne garder que la semaine

create or replace function public.purger_historique()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  j_mvt integer := coalesce((select nullif(valeur, '')::integer from app_config where cle = 'retention_mouvements_jours'), 0);
  j_act integer := coalesce((select nullif(valeur, '')::integer from app_config where cle = 'retention_activite_jours'), 0);
  n_mvt integer := 0; n_act integer := 0;
begin
  if j_mvt > 0 then
    delete from mouvements_stock where created_at < now() - make_interval(days => j_mvt);
    get diagnostics n_mvt = row_count;
  end if;
  if j_act > 0 then
    delete from journal_activite where created_at < now() - make_interval(days => j_act);
    get diagnostics n_act = row_count;
  end if;
  return json_build_object('mouvements_supprimes', n_mvt, 'activites_supprimees', n_act);
end;
$$;
revoke all on function public.purger_historique() from public, anon, authenticated;

-- Planification quotidienne à 03:00 (nécessite l'extension pg_cron : Dashboard › Database › Extensions › pg_cron).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'purger_historique_cikap';
  perform cron.schedule('purger_historique_cikap', '0 3 * * *', 'select public.purger_historique()');
exception when others then
  raise notice 'pg_cron indisponible (%). Activez l''extension, ou lancez à la main :  select public.purger_historique();', sqlerrm;
end $$;
