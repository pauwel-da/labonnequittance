-- ============================================================================
-- La Bonne Quittance — campagnes d'emails automatiques (/admin/campagnes)
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS emails.sql
-- (admin_settings, email_desinscriptions, admin_emails_exclus).
-- Réexécutable sans risque (IF NOT EXISTS / OR REPLACE).
--
-- Les réglages de chaque campagne (activée, heure, délai, email) sont dans
-- admin_settings, clé « campagne:<id> ». La planification est dans
-- campagnes-cron.sql, à exécuter ensuite.
-- ============================================================================

-- 1. Envois : un par campagne et par créneau (ex. chaque jour à 18:00) ────────
create table if not exists public.campagne_envois (
  id                uuid primary key default gen_random_uuid(),
  campagne          text not null,
  planifie_pour     timestamptz not null,
  fenetre_debut     timestamptz not null,
  fenetre_fin       timestamptz not null,
  statut            text not null default 'en_cours' check (statut in ('en_cours', 'termine', 'erreur')),
  nb_valides        int not null default 0,
  nb_avec_quittance int not null default 0,
  nb_exclus         int not null default 0,
  nb_envoyes        int not null default 0,
  nb_echecs         int not null default 0,
  erreur            text null,
  debut             timestamptz not null default now(),
  fin               timestamptz null,
  unique (campagne, planifie_pour)  -- un créneau ne part jamais deux fois
);
alter table public.campagne_envois enable row level security;
-- Aucune policy volontairement : seule la service_role (bypass RLS) lit/écrit.

-- 2. Destinataires : une ligne par compte relancé ─────────────────────────────
create table if not exists public.campagne_destinataires (
  id         uuid primary key default gen_random_uuid(),
  envoi_id   uuid not null references public.campagne_envois (id) on delete cascade,
  campagne   text not null,
  user_id    uuid not null references auth.users (id) on delete cascade,
  email      text not null,
  valide_le  timestamptz not null,
  statut     text not null default 'en_cours' check (statut in ('en_cours', 'envoye', 'echec')),
  message_id text null,
  erreur     text null,
  envoye_le  timestamptz null,
  created_at timestamptz not null default now(),
  unique (campagne, user_id)  -- une seule relance par compte et par campagne
);
create index if not exists campagne_destinataires_envoi_idx on public.campagne_destinataires (envoi_id);
alter table public.campagne_destinataires enable row level security;

-- 3. Jetons du planificateur : pg_cron en crée un à chaque appel de l'app,
--    qui le consomme pour prouver que l'appel vient bien de la base.
create table if not exists public.campagne_jetons_cron (
  jeton      uuid primary key default gen_random_uuid(),
  cree_le    timestamptz not null default now(),
  utilise_le timestamptz null
);
alter table public.campagne_jetons_cron enable row level security;

-- 4. Comptes validés dans une fenêtre, avec ce qui décide de la relance ───────
--    a_quittance : une quittance téléchargée ou envoyée (l'aperçu de l'essai,
--    « visionne », ne compte pas). exclu : désinscrit ou opt-in marketing retiré.
create or replace function public.campagne_cohorte(p_campagne text, p_debut timestamptz, p_fin timestamptz)
returns table (
  user_id      uuid,
  email        text,
  valide_le    timestamptz,
  a_quittance  boolean,
  exclu        boolean,
  deja_relance boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with exclus as (select x.email from public.admin_emails_exclus() x)
  select
    u.id,
    lower(u.email::text),
    u.email_confirmed_at::timestamptz,
    exists (
      select 1 from public.quittances q
      where q.user_id = u.id and q.action in ('telecharge', 'envoye')
    ),
    lower(u.email::text) in (select e.email from exclus e),
    exists (
      select 1 from public.campagne_destinataires d
      where d.campagne = p_campagne and d.user_id = u.id
    )
  from auth.users u
  where u.email_confirmed_at >= p_debut
    and u.email_confirmed_at <  p_fin
    and u.email is not null
    and u.deleted_at is null
  order by u.email_confirmed_at;
$$;

-- 5. Suivi des destinataires : première quittance téléchargée ou envoyée dans
--    les 7 jours après la relance, désinscription après la relance.
create or replace function public.campagne_suivi(p_campagne text, p_depuis timestamptz, p_envoi uuid default null)
returns table (
  id            uuid,
  envoi_id      uuid,
  user_id       uuid,
  email         text,
  valide_le     timestamptz,
  statut        text,
  message_id    text,
  erreur        text,
  envoye_le     timestamptz,
  quittance_le  timestamptz,
  desinscrit_le timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    d.id, d.envoi_id, d.user_id, d.email, d.valide_le, d.statut, d.message_id, d.erreur, d.envoye_le,
    (
      select min(q.created_at)::timestamptz from public.quittances q
      where q.user_id = d.user_id
        and q.action in ('telecharge', 'envoye')
        and q.created_at >= d.envoye_le
        and q.created_at <  d.envoye_le + interval '7 days'
    ),
    (
      select e.created_at from public.email_desinscriptions e
      where e.email = d.email and e.created_at >= d.envoye_le
    )
  from public.campagne_destinataires d
  where d.campagne = p_campagne
    and (d.created_at >= p_depuis or d.envoi_id = p_envoi)
  order by d.valide_le;
$$;

-- 6. Planificateur : jeton à usage unique (créé par pg_cron, valable 10 min) ──
create or replace function public.campagne_jeton_cron()
returns uuid
language sql
volatile
security definer
set search_path = public
as $$
  insert into public.campagne_jetons_cron default values returning jeton;
$$;

create or replace function public.campagne_consommer_jeton(p_jeton uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  trouve boolean;
begin
  delete from public.campagne_jetons_cron where cree_le < now() - interval '7 days';
  update public.campagne_jetons_cron
     set utilise_le = now()
   where jeton = p_jeton
     and utilise_le is null
     and cree_le > now() - interval '10 minutes'
  returning true into trouve;
  return coalesce(trouve, false);
end;
$$;

-- 7. Droits : service_role uniquement (pg_cron appelle le jeton en propriétaire)
revoke execute on function public.campagne_cohorte(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.campagne_suivi(text, timestamptz, uuid)          from public, anon, authenticated;
revoke execute on function public.campagne_jeton_cron()                             from public, anon, authenticated, service_role;
revoke execute on function public.campagne_consommer_jeton(uuid)                    from public, anon, authenticated;
grant  execute on function public.campagne_cohorte(text, timestamptz, timestamptz) to service_role;
grant  execute on function public.campagne_suivi(text, timestamptz, uuid)          to service_role;
grant  execute on function public.campagne_consommer_jeton(uuid)                    to service_role;
