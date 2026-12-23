-- Limite d'appareils par forfait (colonne plans.appareils_max ; vide/null = illimité).
-- À exécuter une fois dans Supabase > SQL Editor. Sans ce script, l'application ne bloque personne.
-- Règles : chaque appareil (navigateur ou application) reçoit un identifiant à sa première connexion.
--   • appareil déjà connu            → toujours accepté ;
--   • nouvel appareil, place libre   → enregistré ;
--   • nouvel appareil, limite atteinte → refusé (l'utilisateur peut en retirer un ou changer de forfait).
-- Les employés ne comptent pas ici (leur nombre est limité par plans.employes_max).

create table if not exists public.appareils (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  nom text,
  plateforme text,                       -- 'web' | 'pwa' | 'android' | 'ios'
  cree_le timestamptz not null default now(),
  derniere_activite timestamptz not null default now(),
  unique (user_id, device_id)
);
alter table public.appareils enable row level security;
drop policy if exists appareils_lecture on public.appareils;
create policy appareils_lecture on public.appareils for select to authenticated using (user_id = auth.uid());
-- Aucune politique d'écriture : tout passe par les fonctions ci-dessous.

create or replace function public.limite_appareils(uid uuid) returns integer
language sql stable security definer set search_path = public as $$
  select p.appareils_max from public.plans p
  where p.id = coalesce(
    (select a.plan_id from public.abonnements a
      where a.user_id = uid and a.statut = 'actif' and (a.date_expiration is null or a.date_expiration > now())
      order by a.date_debut desc limit 1), 'gratuit');
$$;

create or replace function public.ma_limite_appareils() returns integer
language sql stable security definer set search_path = public as $$ select public.limite_appareils(auth.uid()); $$;

create or replace function public.enregistrer_appareil(p_device_id text, p_nom text, p_plateforme text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lim integer; n integer;
begin
  if uid is null then raise exception 'non connecté'; end if;
  if p_device_id is null or length(p_device_id) < 8 then raise exception 'identifiant appareil invalide'; end if;
  if exists (select 1 from public.employes e where e.auth_user_id = uid and coalesce(e.actif, true)) then
    return jsonb_build_object('ok', true, 'employe', true);
  end if;
  lim := public.limite_appareils(uid);
  if exists (select 1 from public.appareils where user_id = uid and device_id = p_device_id) then
    update public.appareils set derniere_activite = now(), nom = coalesce(p_nom, nom) where user_id = uid and device_id = p_device_id;
    select count(*) into n from public.appareils where user_id = uid;
    return jsonb_build_object('ok', true, 'count', n, 'max', lim);
  end if;
  select count(*) into n from public.appareils where user_id = uid;
  if lim is not null and n >= lim then
    return jsonb_build_object('ok', false, 'count', n, 'max', lim);
  end if;
  insert into public.appareils (user_id, device_id, nom, plateforme) values (uid, p_device_id, p_nom, p_plateforme);
  return jsonb_build_object('ok', true, 'count', n + 1, 'max', lim);
end $$;

create or replace function public.retirer_appareil(p_id uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.appareils where id = p_id and user_id = auth.uid();
$$;

grant execute on function public.limite_appareils(uuid), public.ma_limite_appareils(), public.enregistrer_appareil(text, text, text), public.retirer_appareil(uuid) to authenticated;

-- Exemple de configuration (adaptez) :
--   update public.plans set appareils_max = 1    where id = 'gratuit';
--   update public.plans set appareils_max = 2    where id = 'starter';
--   update public.plans set appareils_max = null where id = 'premium';   -- illimité
-- Vérification :
select id, nom, appareils_max from public.plans order by ordre_affichage;
