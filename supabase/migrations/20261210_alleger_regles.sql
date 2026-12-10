-- Alleger les regles d'acces et le cron des rappels (10/12/2026, apres le
-- blocage du serveur des 8 et 9 decembre).
--
-- 1. Les regles restrictives appelaient leur fonction (s33_acces_limite,
--    s33_voit, s33_is_admin) pour CHAQUE ligne lue : 1 159 appels pour la
--    seule liste des documents (19 a 40 ms au lieu de 0,6 ms). Ecrites
--    (select fonction()), elles sont calculees une seule fois par demande.
--    La protection est la meme : ces fonctions ne dependent que de la
--    personne connectee, jamais de la ligne.
-- 2. Rappels du calendrier : verifies toutes les 5 minutes au lieu de chaque
--    minute. s33_rappels_dus() tolere deja 15 minutes de retard : aucun
--    rappel n'est perdu, il peut arriver jusqu'a 5 minutes apres l'heure.
--
-- Rien n'est supprime (pas de DROP) : uniquement ALTER POLICY, qui ne fait
-- pas recharger le cache de schema de PostgREST.
-- lock_timeout : si une table est occupee, tout echoue et rien ne change ;
-- on rejoue alors la migration plus tard.

do $$
declare
  t text;
begin
  perform set_config('lock_timeout', '4s', true);

  -- Acces limite (stagiaire) : 23 tables
  foreach t in array array[
    'activity_log', 'bureau_incidents', 'calendar_events', 'chantier_reserves',
    'chantier_visites', 'client_briefs', 'client_messages', 'clients',
    'contacts_pro', 'generated_documents', 'ig_events', 'library',
    'mat_materials', 'mat_supplier_photos', 'mat_suppliers', 'media',
    'pieces_dossier', 'portal_plan_comments', 'portal_visits',
    'project_templates', 'prospects', 'pv_chantier', 'reunions']
  loop
    execute format(
      'alter policy %I on public.%I'
      || ' using (not (select public.s33_acces_limite()))'
      || ' with check (not (select public.s33_acces_limite()))',
      's33_limite_' || t, t);
  end loop;

  -- Sections reglees par l'admin (onglet Equipe)
  alter policy s33_section_admin_docs on public.admin_docs
    using ((select public.s33_voit('administratif')))
    with check ((select public.s33_voit('administratif')));
  alter policy s33_section_cabinet_docs on public.cabinet_docs
    using ((select public.s33_voit('administratif')))
    with check ((select public.s33_voit('administratif')));
  alter policy s33_section_charges on public.charges
    using ((select public.s33_voit('finance')))
    with check ((select public.s33_voit('finance')));
  alter policy s33_section_entrees on public.entrees
    using ((select public.s33_voit('finance')))
    with check ((select public.s33_voit('finance')));
  alter policy s33_section_devis on public.devis
    using ((select public.s33_voit('devis')))
    with check ((select public.s33_voit('devis')));
  alter policy s33_section_factures on public.invoices
    using ((select public.s33_voit('invoices')))
    with check ((select public.s33_voit('invoices')));
  alter policy s33_section_echeances on public.honoraires_echeances
    using ((select public.s33_voit('invoices')))
    with check ((select public.s33_voit('invoices')));
  alter policy s33_section_paiements on public.payments
    using ((select public.s33_voit('invoices')))
    with check ((select public.s33_voit('invoices')));

  -- Salaires : admin et co-admins
  alter policy s33_garde_salaires on public.salaires
    using ((select public.s33_is_admin()))
    with check ((select public.s33_is_admin()));
  alter policy s33_garde_salaires_paiements on public.salaires_paiements
    using ((select public.s33_is_admin()))
    with check ((select public.s33_is_admin()));

  -- Rapports : chacune les siens, admin et co-admins tous
  alter policy dr_select on public.daily_reports
    using ((user_id = (select auth.uid())::text) or (select public.s33_is_admin()));
  alter policy dr_delete on public.daily_reports
    using ((user_id = (select auth.uid())::text) or (select public.s33_is_admin()));
  alter policy dr_insert on public.daily_reports
    with check ((user_id = (select auth.uid())::text) or (select public.s33_is_admin()));
  alter policy dr_update on public.daily_reports
    using ((user_id = (select auth.uid())::text) or (select public.s33_is_admin()))
    with check ((user_id = (select auth.uid())::text) or (select public.s33_is_admin()));

  -- Rappels du calendrier : toutes les 5 minutes (meme nom : remplace la
  -- tache existante, meme commande)
  perform cron.schedule(
    'send-reminders-every-minute',
    '*/5 7-18 * * 1-6',
    $cmd$
  select net.http_post(
    url := 'https://yjxcqptgugatrxeyzrdc.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json')
  )
  where exists (select 1 from public.s33_rappels_dus());
  $cmd$
  );
end $$;
