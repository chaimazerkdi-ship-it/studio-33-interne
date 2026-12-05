-- Alleger le serveur (courriel de Supabase « Disk IO Budget », 04/12/2026).
--
-- 1. Les deux journaux techniques avaient gonfle : 65 Mo chacun pour quelques
--    centaines ou milliers de lignes (la place des lignes supprimees n'est
--    jamais rendue). On les vide par TRUNCATE, qui rend la place : la base
--    passe d'environ 168 Mo a environ 40 Mo et tient en memoire.
--    On perd seulement des traces de diagnostic (reponses web des 6 dernieres
--    heures, historique des taches planifiees des 7 derniers jours).
--
-- 2. Le rappel du calendrier tournait chaque minute (720 fois par jour) et
--    lancait chaque fois la fonction send-reminders, pour 19 evenements avec
--    rappel. La tache cron ne l'appelle plus que si un rappel est du
--    (public.s33_rappels_dus()). Le samedi est ajoute (lundi au samedi).
--
-- 3. public.s33_rappels_dus() calcule l'heure du rappel a l'heure du Maroc
--    (Africa/Casablanca). La v1 de send-reminders lisait l'heure comme une
--    heure UTC et prevenait 1 h trop tard.
--
-- Rien n'est supprime (pas de DROP).

truncate net._http_response;
truncate cron.job_run_details;

-- Evenements dont le rappel est du maintenant (fenetre : 15 min de retard
-- toleres, 30 s d'avance), pas encore envoye. Heure absente ou mal formee :
-- 09:00.
create or replace function public.s33_rappels_dus()
returns setof public.calendar_events
language sql
stable
set search_path = public
as $$
  select e.*
  from public.calendar_events e
  where e.reminder_minutes is not null
    and e.reminder_sent_at is null
    and e.date between current_date - 1 and current_date + 31
    and ((e.date + case when e.time_start ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9]$'
                        then e.time_start::time else time '09:00' end)
         at time zone 'Africa/Casablanca')
        - make_interval(mins => e.reminder_minutes)
        between now() - interval '15 minutes' and now() + interval '30 seconds'
$$;

revoke all on function public.s33_rappels_dus() from public, anon, authenticated;
grant execute on function public.s33_rappels_dus() to service_role;

-- Meme nom : remplace la tache existante (meme utilisateur postgres)
select cron.schedule(
  'send-reminders-every-minute',
  '* 7-18 * * 1-6',
  $cmd$
  select net.http_post(
    url := 'https://yjxcqptgugatrxeyzrdc.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json')
  )
  where exists (select 1 from public.s33_rappels_dus());
  $cmd$
);
