-- ============================================================================
-- La Bonne Quittance — planification des campagnes (/admin/campagnes)
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS campagnes.sql et une
-- fois le code déployé. Réexécutable : cron.schedule remplace la tâche du
-- même nom.
--
-- Chaque heure pile, Postgres appelle /api/cron/campagnes avec un jeton à usage
-- unique. L'app envoie alors les campagnes actives dont c'est l'heure (heure de
-- Paris, été comme hiver) ; les autres appels ne font rien.
--
-- Si les deux « create extension » échouent : activer pg_cron et pg_net dans
-- Database > Extensions, puis relancer le script.
-- Tout arrêter : select cron.unschedule('lbq-campagnes');
-- Derniers appels : select * from net._http_response order by created desc limit 5;
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'lbq-campagnes',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://labonnequittance.fr/api/cron/campagnes',
    body := jsonb_build_object('jeton', public.campagne_jeton_cron()),
    timeout_milliseconds := 60000
  );
  $$
);
