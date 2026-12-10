-- « Mes chantiers » (10/12/2026, accord de Chaima) : trois cases de plus.
-- Rien n'est supprime ni modifie : les lignes existantes gardent ces cases
-- vides, et les regles d'acces de chaque table s'y appliquent telles quelles.
--
-- 1. pv_chantier.avancement_lots : avancement par secteur releve a la visite,
--    { "<cle du secteur>": 0 a 100 }. La jauge globale (avancement_pct) en est
--    la moyenne ponderee.
-- 2. projects.chantier : reglages du chantier,
--    { "plans": [ { "id", "niveau", "media_id", "page", "image_path", "tn" } ],
--      "nc": [ cles des secteurs non concernes ],
--      "intervenants": { "<role>": "<nom>" } }.
-- 3. chantier_reserves.plan : place du point sur un plan,
--    { "plan_id", "niveau", "x", "y" } (x et y entre 0 et 1).
--
-- lock_timeout : si une table est occupee, tout echoue et rien ne change.

do $$
begin
  perform set_config('lock_timeout', '4s', true);

  alter table public.pv_chantier       add column if not exists avancement_lots jsonb;
  alter table public.projects          add column if not exists chantier jsonb;
  alter table public.chantier_reserves add column if not exists plan jsonb;
end $$;

comment on column public.pv_chantier.avancement_lots is 'Avancement par secteur a la visite : { cle du secteur : 0-100 }';
comment on column public.projects.chantier is 'Reglages du chantier : plans par niveau, secteurs non concernes, noms des intervenants';
comment on column public.chantier_reserves.plan is 'Place du point sur un plan : { plan_id, niveau, x, y } (x, y entre 0 et 1)';
