-- ============================================================
-- ANNONCES & PROMOTIONS — pilotées depuis Supabase (aucun code à modifier)
-- + durée maximale d'un enregistrement vocal réglable en base
-- ============================================================
-- Comment l'utiliser :
--   * Table Editor > annonces > Insert row  (ou SQL ci-dessous)
--   * actif = true et la date du jour entre date_debut et date_fin  → le bandeau
--     apparaît en haut de l'accueil, en français ou en anglais selon la langue
--     de l'utilisateur.
--   * reduction_pct + appliquer_aux_abonnements = true → le pourcentage est
--     appliqué au prix affiché ET au montant réellement débité.
-- ============================================================

create table if not exists annonces (
  id uuid primary key default gen_random_uuid(),
  actif boolean not null default true,

  -- Ordre d'affichage (le plus grand en premier)
  priorite integer not null default 0,

  -- Où l'afficher : 'accueil' (d'autres écrans pourront s'ajouter)
  emplacements text[] not null default array['accueil'],

  -- Habillage prédéfini : 'noel' | 'promo' | 'nouvel_an' | 'ete' | 'info' | 'custom'
  -- 'custom' = utilise couleur_debut / couleur_fin / decor
  theme text not null default 'promo',

  -- Textes (si *_en est vide, le français est utilisé)
  titre_fr text not null,
  titre_en text,
  message_fr text,
  message_en text,

  -- Icône : un nom Feather ('gift', 'tag', 'star'…) OU un emoji ('🎄', '🎅', '🔥')
  icone text,

  -- Décor : emojis flottants, ex. '❄️🎄⭐'  (vide = décor du thème)
  decor text,

  -- Couleurs personnalisées (hex), prioritaires sur le thème. Ex. '#C62828'
  couleur_debut text,
  couleur_fin text,
  couleur_texte text,

  -- Ton propre design : une image (URL, ex. Cloudinary) affichée en fond du bandeau
  image_url text,

  -- Pastille de pourcentage affichée sur le bandeau (ex. 15 → « -15% »)
  reduction_pct numeric,

  -- true = ce pourcentage est réellement déduit du prix des abonnements
  appliquer_aux_abonnements boolean not null default false,
  -- Plans concernés par la réduction (null = tous les plans payants)
  plans_concernes text[],

  -- Bouton d'action
  bouton_fr text,
  bouton_en text,
  -- 'aucune' | 'premium' (ouvre la page des plans) | 'url' | 'route' (page de l'app)
  action text not null default 'aucune',
  lien text,

  -- Public : null = tout le monde, sinon par exemple array['FREE','TRIAL']
  statuts_cibles text[],
  -- L'utilisateur peut-il fermer le bandeau ?
  fermable boolean not null default true,

  date_debut timestamptz,
  date_fin timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_annonces_actif on annonces(actif, priorite desc);

alter table annonces enable row level security;
drop policy if exists "Lecture des annonces actives" on annonces;
create policy "Lecture des annonces actives" on annonces for select
  using (
    actif = true
    and (date_debut is null or date_debut <= now())
    and (date_fin is null or date_fin >= now())
  );

create or replace function annonces_maj_date() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists trg_annonces_maj on annonces;
create trigger trg_annonces_maj before update on annonces
  for each row execute function annonces_maj_date();

-- Durée maximale d'un audio (secondes) : modifiable à tout moment
insert into app_config (cle, valeur, type) values ('duree_max_vocal_secondes', '20', 'number')
  on conflict (cle) do nothing;
-- Pour changer : update app_config set valeur = '30' where cle = 'duree_max_vocal_secondes';

-- ------------------------------------------------------------
-- EXEMPLES (désactivés : passe actif à true pour les afficher)
-- ------------------------------------------------------------
insert into annonces (actif, theme, titre_fr, titre_en, message_fr, message_en, icone, bouton_fr, bouton_en, action, date_debut, date_fin, priorite)
values
  (false, 'noel',
   'Joyeux Noël !', 'Merry Christmas!',
   'Toute l''équipe Cikap vous souhaite de belles fêtes et de bonnes ventes.',
   'The whole Cikap team wishes you happy holidays and great sales.',
   '🎄', null, null, 'aucune', '2026-12-18', '2026-12-27', 5);

insert into annonces (actif, theme, titre_fr, titre_en, message_fr, message_en, icone, reduction_pct, appliquer_aux_abonnements, bouton_fr, bouton_en, action, date_debut, date_fin, priorite)
values
  (false, 'promo',
   '15% de réduction', '15% off',
   'Profitez-en maintenant sur votre abonnement Cikap.',
   'Enjoy it now on your Cikap subscription.',
   'tag', 15, true, 'Profiter', 'Get it now', 'premium', '2026-12-01', '2026-12-31', 10);
