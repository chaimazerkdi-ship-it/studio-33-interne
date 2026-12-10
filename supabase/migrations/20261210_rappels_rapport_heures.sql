-- Rappels « rapport du jour » : de nouveau a 9 h 30, 17 h et 20 h (10/12/2026).
--
-- Le Maroc est a l'heure GMT (UTC+0) toute l'annee depuis le 20/09/2026. Les
-- taches cron sont en heure universelle : reglees quand le Maroc etait a
-- UTC+1, elles passaient depuis a 8 h 30, 16 h et 19 h. Chaima a choisi de
-- retrouver les heures d'avant (10/12/2026).
-- Seul l'horaire change : la commande de chaque tache reste la meme
-- (cron.alter_job). Rien n'est supprime.

select cron.alter_job((select jobid from cron.job where jobname = 'rappel-rapport-matin'), schedule := '30 9 * * 1-6');
select cron.alter_job((select jobid from cron.job where jobname = 'rappel-rapport-17h'),   schedule := '0 17 * * 1-6');
select cron.alter_job((select jobid from cron.job where jobname = 'rappel-rapport-20h'),   schedule := '0 20 * * 1-6');
