-- Acces limite (stagiaire) — demande de Chaima, 08/12/2026.
--
-- Une personne dont permissions.acces_limite = true (case « Stagiaire : acces
-- limite » dans Profil -> Equipe) n'utilise que Mon Rapport, la Messagerie,
-- Concours / Appels d'offres et Mes taches. L'app cache le reste ; ici, le
-- serveur lui refuse aussi les donnees metier, par des politiques
-- RESTRICTIVES (elles retirent des droits, n'en donnent aucun).
--
-- Elle garde : projects (nom du projet de son rapport et de ses taches),
-- daily_reports, user_tasks, concours, messages, message_reads, team_members,
-- user_profiles, notifications, push_subscriptions, presence, conges,
-- app_config, dashboard_config. Factures, devis, finances, administratif et
-- salaires sont deja fermes par ses sections (toutes a false).
-- Elle ne peut pas retirer sa limite : s33_garde_equipe reserve les droits a
-- l'admin. Ajout seul : rien n'est supprime.

create or replace function public.s33_acces_limite()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select tm.role <> 'admin' and coalesce((tm.permissions->>'acces_limite')::boolean, false)
    from public.team_members tm
    where tm.user_id = (select auth.uid())::text and tm.active
    limit 1
  ), false)
$$;

revoke all on function public.s33_acces_limite() from public, anon;
grant execute on function public.s33_acces_limite() to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array[
    'clients', 'contacts_pro', 'prospects',
    'media', 'library', 'generated_documents', 'pieces_dossier', 'project_templates',
    'mat_materials', 'mat_suppliers', 'mat_supplier_photos',
    'pv_chantier', 'chantier_reserves', 'chantier_visites', 'reunions', 'calendar_events',
    'client_briefs', 'client_messages', 'portal_plan_comments', 'portal_visits',
    'bureau_incidents', 'activity_log', 'ig_events'
  ] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 's33_limite_' || t) then
      execute format(
        'create policy %I on public.%I as restrictive for all to authenticated
           using (not public.s33_acces_limite()) with check (not public.s33_acces_limite())',
        's33_limite_' || t, t);
    end if;
  end loop;
end $$;

-- Fichiers du stockage : aucun pour elle (les pieces jointes de la messagerie
-- sont dans la table messages)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 's33_limite_stockage') then
    create policy s33_limite_stockage on storage.objects as restrictive for all to authenticated
      using (not public.s33_acces_limite()) with check (not public.s33_acces_limite());
  end if;
end $$;
