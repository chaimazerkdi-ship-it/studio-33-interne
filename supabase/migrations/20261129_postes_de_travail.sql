-- Postes de travail : ce que l'agent Windows transmet (demande de Chaima, 29/11/2026).
-- PAS ENCORE APPLIQUEE : attend l'accord de Chaima (changement de base) et
-- l'information ecrite des collaboratrices (loi 09-08, art. 5).
--
-- Ajout seul : rien d'existant n'est modifie.
--
-- Qui ecrit : la fonction serveur `agent-poste` seule (cle serveur). Aucune
-- politique d'ecriture : ni la cle publique ni une session ne peuvent
-- inscrire, corriger ou effacer une activite.
-- Qui lit : l'admin et les co-admins (s33_is_admin) ; chaque personne lit ce
-- qui a ete transmis pour ELLE (transparence).

create table if not exists public.postes (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,                 -- team_members.user_id
  user_name       text not null check (length(user_name) <= 120),
  machine         text check (length(machine) <= 80),
  code_hash       text,                          -- empreinte du code d'installation (usage unique, 48 h)
  code_expire     timestamptz,
  jeton_hash      text unique,                   -- empreinte du jeton du poste
  version         text,
  reglages        jsonb not null default '{}'::jsonb,
  etat            jsonb,
  installe_le     timestamptz,
  dernier_contact timestamptz,
  retire_le       timestamptz,
  created_by      text,
  created_at      timestamptz not null default now()
);

create table if not exists public.poste_activite (
  id         bigint generated always as identity primary key,
  poste_id   uuid   not null references public.postes(id) on delete cascade,
  user_id    text   not null,
  debut      timestamptz not null,               -- debut de la tranche de 5 minutes
  logiciel   text   not null check (length(logiciel) <= 40),
  fichier    text   not null default '' check (length(fichier) <= 180),
  actif_s    integer not null check (actif_s between 0 and 330),
  inactif_s  integer not null check (inactif_s between 0 and 330),
  project_id bigint references public.projects(id) on delete set null,
  unique (poste_id, debut, logiciel, fichier)
);
create index if not exists poste_activite_user_debut on public.poste_activite (user_id, debut desc);
create index if not exists poste_activite_projet on public.poste_activite (project_id, debut desc);

create table if not exists public.poste_fichiers (
  id          bigint generated always as identity primary key,
  poste_id    uuid   not null references public.postes(id) on delete cascade,
  user_id     text   not null,
  chemin      text   not null check (length(chemin) <= 500),
  nom         text   not null,
  ext         text   not null,
  taille      bigint not null default 0,
  modifie_le  timestamptz,
  empreinte   text,                              -- SHA-256 de la derniere version relevee
  project_id  bigint references public.projects(id) on delete set null,
  supprime_le timestamptz,
  vu_le       timestamptz not null default now(),
  unique (poste_id, chemin)
);
create index if not exists poste_fichiers_projet on public.poste_fichiers (project_id, modifie_le desc);
create index if not exists poste_fichiers_empreinte on public.poste_fichiers (empreinte) where empreinte is not null;

-- Historique : une ligne par version relevee (pas le contenu du fichier).
create table if not exists public.poste_fichiers_versions (
  id         bigint generated always as identity primary key,
  fichier_id bigint not null references public.poste_fichiers(id) on delete cascade,
  evt_id     text   not null unique,             -- un meme envoi recu deux fois n'est compte qu'une fois
  action     text   not null check (action in ('inventaire','cree','modifie','supprime')),
  taille     bigint not null default 0,
  modifie_le timestamptz,
  empreinte  text,
  releve_le  timestamptz not null default now()
);
create index if not exists poste_versions_fichier on public.poste_fichiers_versions (fichier_id, releve_le desc);

-- Dossier rattache a la main a un projet, quand le nom du projet n'est pas
-- dans le chemin. poste_id vide = vaut pour tous les postes.
create table if not exists public.poste_dossiers (
  id         bigint generated always as identity primary key,
  poste_id   uuid references public.postes(id) on delete cascade,
  motif      text not null check (length(motif) between 3 and 300),
  project_id bigint not null references public.projects(id) on delete cascade,
  created_by text,
  created_at timestamptz not null default now()
);

alter table public.postes                  enable row level security;
alter table public.poste_activite          enable row level security;
alter table public.poste_fichiers          enable row level security;
alter table public.poste_fichiers_versions enable row level security;
alter table public.poste_dossiers          enable row level security;

revoke all on public.postes, public.poste_activite, public.poste_fichiers,
              public.poste_fichiers_versions, public.poste_dossiers from anon;
revoke insert, update, delete on public.postes, public.poste_activite, public.poste_fichiers,
              public.poste_fichiers_versions from authenticated;
-- Les empreintes du code et du jeton ne sortent jamais vers l'app
revoke select on public.postes from authenticated;
grant select (id, user_id, user_name, machine, code_expire, version, reglages, etat,
              installe_le, dernier_contact, retire_le, created_at)
  on public.postes to authenticated;

create policy postes_lecture on public.postes for select to authenticated
  using (public.s33_is_admin() or user_id = (select auth.uid())::text);
create policy poste_activite_lecture on public.poste_activite for select to authenticated
  using (public.s33_is_admin() or user_id = (select auth.uid())::text);
create policy poste_fichiers_lecture on public.poste_fichiers for select to authenticated
  using (public.s33_is_admin() or user_id = (select auth.uid())::text);
create policy poste_versions_lecture on public.poste_fichiers_versions for select to authenticated
  using (exists (select 1 from public.poste_fichiers f where f.id = fichier_id
                 and (public.s33_is_admin() or f.user_id = (select auth.uid())::text)));
-- Rattacher un dossier a un projet : l'admin principale, depuis l'app
create policy poste_dossiers_lecture on public.poste_dossiers for select to authenticated
  using (public.s33_is_admin());
create policy poste_dossiers_admin on public.poste_dossiers for all to authenticated
  using (public.s33_admin_principale()) with check (public.s33_admin_principale());

-- Conservation : le detail de l'activite (tranches de 5 minutes) est efface
-- apres 12 mois ; les codes d'installation jamais utilises, apres 7 jours.
create or replace function public.s33_purger_postes() returns void
language sql security definer set search_path = public as $$
  delete from public.poste_activite where debut < now() - interval '12 months';
  delete from public.postes where jeton_hash is null and installe_le is null
                              and created_at < now() - interval '7 days';
$$;
revoke all on function public.s33_purger_postes() from public, anon, authenticated;

select cron.schedule('purge-postes', '20 3 * * *', $$ select public.s33_purger_postes() $$)
where not exists (select 1 from cron.job where jobname = 'purge-postes');
