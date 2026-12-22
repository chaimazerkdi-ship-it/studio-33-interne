# Studio 33 Manager — contexte pour les agents IA

## En bref
Application interne de **Studio 33 Architects** (Agadir, Maroc), fondée par
**Chaima Zerkdi**. Une seule page HTML (`index.html`, CSS et JavaScript en
ligne), sans framework ni étape de compilation.

## Fichiers
- `index.html` — toute l'application (≈ 40 000 lignes, plusieurs blocs `<script>`)
- `sw.js` — service worker (cache hors ligne, notifications)
- `generators/` — générateurs ouverts dans un cadre (CPS, planning, note d'honoraires)
- `brief.html` — page autonome
- `supabase/functions/` — fonctions serveur Supabase (Deno)
- `supabase/migrations/` — changements de base de données
- `_tests/` — tests de l'app (Playwright, serveur simulé, données inventées) ;
  le dossier commence par `_` : il n'est pas publié sur le site

## Mise en ligne
- GitHub Pages publie la branche `main` sur **https://client.studio33.ma**
  (fichier `CNAME`). Rien d'autre : pas de Netlify, pas de glisser-déposer.
- On développe sur une branche de travail. **Chaque modification est publiée
  directement** dans `main` une fois les vérifications passées, sans attendre
  de « publie » (demande de Chaima, 31/10/2026). Une modification de la base
  ou un choix qui revient à Chaima se demande toujours avant.
- À chaque publication, mettre à jour `const S33_BUILD = '...';` dans
  `index.html` (date + courte description, **sans apostrophe**).

## Données et comptes
- Base, fichiers et comptes : **Supabase** (projet `yjxcqptgugatrxeyzrdc`).
- Connexion par Supabase Auth (identifiant → `<identifiant>@studio33.ma`).
  Le tableau `USERS` de l'app ne contient **aucun mot de passe** et ne sert
  qu'à l'affichage.
- Le rôle qui fait foi côté serveur est `app_metadata.s33_role` (`admin`),
  que seul le serveur peut écrire. `user_metadata.role` est modifiable par la
  personne elle-même : ne jamais s'y fier pour un droit.
- Les fichiers du stockage s'ouvrent et s'envoient avec la session de la
  personne connectée (`'Bearer ' + (supabaseToken || SUPABASE_KEY)`).
- Les portails publics (espace client, signature de devis, PV, entreprise,
  facture) passent par leurs fonctions serveur, jamais par la clé publique.
- **Stockage sans compte : fermé** (20/11/2026). Les politiques restrictives
  `s33_sans_compte_*` retirent aux visiteurs sans compte la lecture, le dépôt
  et la suppression dans `admin-docs` (et le dépôt dans `soil-public`).
- **Lien envoyé à un client** : toujours `s33LienCourt(type, jeton)` →
  `client.studio33.ma/<type>/?<début du jeton>` (`pv`, `espace`,
  `chantier`, `questionnaire`, `facture`). **Devis** : `s33LienCourt('devis', jeton, num)`
  → `client.studio33.ma/honoraires/?DEV-019` (choix de Chaima, 31/10/2026, en
  connaissance de cause : taper un autre numéro ouvre l'autre devis s'il a
  déjà été partagé ; le mot « honoraires » plutôt que « devis » dans le lien).
  La page `/<type>/` (`/honoraires/` pour un devis) retrouve le lien complet
  par la fonction `lien-court`. Les anciens liens (`/devis/?…`, liens longs)
  restent valides.
- **Tâches** (`projects.tasks`, une liste JSON) : toujours modifier par
  `s33MajTaches(projId, modifier)`. Elle relit la liste (sans relecture
  réussie, rien n'est écrit) et n'enregistre que si personne ne l'a changée
  entre-temps (fonction SQL `s33_maj_taches`). Ne jamais écrire
  `sbUpdate('projects', id, { tasks })` directement : une relecture ratée
  effaçait toutes les tâches du projet.
- **Dates du jour** : `s33Aujourdhui()` / `s33DateLocale(d)` (heure du
  téléphone). `toISOString().slice(0, 10)` donne la date en temps universel :
  fausse autour de minuit dès que le pays n'est pas à UTC+0.
- **Heure du Maroc** : GMT (UTC+0) toute l'année depuis le 20/09/2026 (base
  de fuseaux 2026e ; avant : UTC+1). Ne jamais supposer « UTC+1 ». La base
  (Postgres 17.6) a une table de fuseaux plus ancienne : `at time zone
  'Africa/Casablanca'` y donne encore UTC+1. Les horaires des tâches cron
  sont en UTC, donc à l'heure du Maroc aujourd'hui.
- Un enregistrement raté ne s'annonce jamais « ajouté » ou « sauvegardé
  localement » : on le dit, et on garde la saisie pour réessayer.
- **Numéros de facture et de devis** : toujours `await s33NumeroSuivant('facture' | 'devis')`
  (fonction SQL `s33_prochain_numero`, sous verrou, jamais sous le plus haut
  numéro existant). Ne jamais calculer un numéro depuis un compteur local ni
  réécrire `app_config` : c'est ce qui a remis le compteur à 1 en juillet 2026.
- **Créer une facture** : toujours `await s33CreerFacture({...})` (formulaire,
  validation de devis, échéances d'honoraires, Samia) : numéro par la base,
  échéance, TVA habituelle du projet, échéance d'honoraires liée. Pas
  d'insertion directe dans `invoices`.
- **Détail de la mission d'un devis** (`devis.mission_detail`,
  `{ actif, modele, items: [{ t, ok }] }`) : modèles par type de projet dans
  `S33_MISSIONS` ; seules les lignes cochées, et seulement si « Dans le
  devis » est coché, vont dans l'aperçu, le PDF et la page de signature du
  client (`s33DvMissionListe()`, fonction `devis-sign` → `mission`). Dans
  le document, il vient après le tableau d'échéancier.
- **Référence d'un nouveau devis** = son numéro (`ref = num`, donné par
  `s33NumeroSuivant('devis')` à l'enregistrement).
- **Matériaux** (`mat_materials`) : `price` = prix client, `price_archi` =
  prix architecte (vu par l'équipe dans l'app, jamais dans une page ou un
  document client), `dimensions` en texte libre.
- **Cachet du cabinet** : fichier du stockage `admin-docs/cabinet/cachet.png`
  (jamais dans le dépôt, qui est public), déposé par l'admin seule dans
  Profil → Cachet (politiques restrictives `s33_cachet_*`). Posé
  automatiquement sur les devis, factures et notes d'honoraires :
  `s33CachetCharger()` puis `s33CachetDessiner(doc, cachet, x, y, l, h)`.
- **Facture — client** : nom, adresse (`clients.address`), email et ICE
  (`clients.ice`, chiffres seulement, pour une société), saisis dans la fiche
  client ou le formulaire de facture. Le téléphone du client n'est pas imprimé.
- **Facture — mode de paiement** : seulement celui choisi pour la facture
  (`invoices.payment_method`, et le n° du chèque), jamais « espèces ou
  virement ». La loi (art. 145 du CGI) demande l'adresse du client et le mode
  de paiement (choix de Chaima, 19/11/2026).
- **Espace client unique** (20/11/2026) : un lien par client (bouton « Espace
  client » de la fiche client → `s33EspaceClientPartager(id)`, jeton
  `clients.portal_token`, lien `s33LienCourt('espace', jeton)`). Le client
  voit tous ses projets, même terminés, sauf ceux dont l'accès est suspendu
  (`projects.portal_revoked_at`). Les liens par projet restent valides et
  montrent « Mes projets » quand le client en a plusieurs. Les documents
  visibles se choisissent toujours projet par projet.
- **Facture envoyée par lien** : bouton « Envoyer » → `s33FactureEnvoyer(id)`
  (jeton `invoices.share_token`, lien `s33LienCourt('facture', jeton)`,
  message WhatsApp préparé). Le client ouvre `?facture=<jeton>` : la fonction
  `facture-client` renvoie sa facture, le PDF est dessiné par
  `s33BuildFacturePdf({ inv, client, project, cachet })`, le même que dans
  l'app (`s33InvoicePdf`).
- **N° de l'Ordre** : « Architecte — Ordre national des architectes n° 5245 »
  en bas des factures, devis et notes d'honoraires.
- **Montant d'une facture** (`invoices.amount`) : **TTC**. Le HT se déduit avec
  `s33InvTvaRate(inv)`.
- **Visites de chantier** : un seul module, le **PV de chantier**
  (`pv_chantier`). « Nouvelle visite » sur un projet → `s33PvNouveauPour(pid)` ;
  un PV rédigé par Samia → `s33PvBrouillonTexte(pid, texte)` (brouillon à
  compléter). L'avancement (`avancement_pct`, `notes`) est dans le PV ; la
  fiche projet montre les PV et les comptes-rendus de réunion (`reunions`).
  Une réserve levée : `statut: 'levée'` (avec accent) et `levee_date`.
  `chantier_visites` n'est plus écrite.
- **Mes chantiers** (10/12/2026, demande de Chaima : le PV n'était « pas
  intuitif ») : l'entrée du menu (page `pvchantier`) montre les projets en
  phase `Chantier` avec leur photo ; un chantier s'ouvre sur sa fiche
  (`s33McOuvrir(pid)`, onglets Avancement / Points / PV / Plans ; depuis une
  fiche projet : `s33McAller(pid)`). Tout l'affichage passe par
  `renderContent()`.
  - **Secteurs** : liste `SECTEURS` (28, dans l'ordre des travaux, avec un
    poids). Une jauge par secteur dans `pv_chantier.avancement_lots`
    (`{ clé: 0-100 }`), reprise de la visite précédente ; `avancement_pct` =
    `pctGlobal()` (moyenne pondérée), calculé à l'enregistrement, jamais saisi.
    Un ancien PV sans jauges garde son pourcentage. Le nom d'un secteur sert
    de « lot » d'un point : ne pas le renommer sans reprendre les points.
  - **Réglages d'un chantier** : `projects.chantier` =
    `{ plans: [{ id, niveau, media_id, page, image_path }], nc: [secteurs qui
    ne le concernent pas], intervenants: { rôle: nom } }`, toujours écrit par
    `majChantier(pid, modifier)` (relire, modifier, écrire). Jamais d'image
    dedans : la ligne du projet est lue à chaque ouverture.
  - **Intervenants** : cases à cocher (`INTERVENANTS`), nom facultatif ;
    rangés dans `pv.presents` (`{ role, nom, entreprise }`). Un présent peut
    donc n'avoir qu'un rôle.
  - **Points** : réserves et actions réunies. Un point = une ligne
    `chantier_reserves` (secteur → `lot`, quoi → `description`, pour quand →
    `deadline`, qui → `entreprise`) ; la gravité n'est plus demandée
    (`mineur`). Même formulaire partout : `ouvrirPoint(ctx)`. Hors visite, le
    point va dans le brouillon du chantier, repris ou créé
    (`dansBrouillon()`). Les anciennes « actions » ne s'affichent que dans les
    PV qui en ont.
  - **Plans par niveau** : une page de plan est rendue une fois en image,
    déposée dans le stockage (`proj/<id>/Plans_chantier/`), et les points y
    sont des repères (`chantier_reserves.plan` = `{ plan_id, niveau, x, y }`,
    x et y entre 0 et 1 ; dans un brouillon : annotation `t: 'pin'`).
  - **Une visite** : `renderEditor()` garde la position de l'écran,
    `majSec(nom)` ne redessine qu'une partie. Enregistrement automatique 2 s
    après le dernier geste ; `saveCur()` passe en file (une écriture à la
    fois) et n'envoie que les colonnes modifiées. Une visite neuve non
    touchée ne laisse pas de brouillon.
  - **Lecture** : `loadAll()` lit les PV **sans** `photos` ni `sign_data`
    (`PV_LEGER` : 15 Ko au lieu de 3,4 Mo en décembre 2026). Avant d'ouvrir ou
    d'examiner un PV : `await pvComplet(id)`. Sans cette lecture, rien ne
    s'ouvre : un PV ouvert sans ses photos les effacerait à l'enregistrement.
  - **PV imprimé** (`buildPdf`) : présents, avancement par secteur, tableau
    de suivi des points précédents (délai, statut — gardé dans `pv.rappel` à
    la fin de la visite), nouveaux points en bordereau par lot, décisions,
    repérage sur plan, puis les photos à **12 par page** (grille 3 × 4).
- **Rapports — vu et avis** (24/11/2026) : colonnes `daily_reports.vu_le`,
  `avis` (`bien` / `a_revoir`), `avis_commentaire`, `avis_le`, écrites par
  l'admin principale seule (déclencheur `s33_garde_avis_rapport` : pour les
  autres, ces colonnes ne bougent pas ; un rapport modifié par son auteur
  redevient « pas encore vu »). « Vu » automatique quand la barre du bas de la
  carte reste à l'écran (`s33RapportsVuObserver`) ; barre commune
  `s33RapportAvisHTML(rows)` ; pouce ou commentaire → notification + push à
  l'employée (`_s33RapportPrevenir`), jamais pour le simple « vu ».
  Commentaire affiché en rouge. 25/11/2026 : l'employée confirme
  (`avis_lu_le`, « C'est compris ») ou répond (`avis_reponse`, « J'ai une
  question » → notification + push aux admins) ; la fenêtre
  `s33AvisAConfirmer()` s'ouvre avec le formulaire de rapport (page Mon
  Rapport, fenêtre du rapport du jour) tant qu'un commentaire ou un « à
  revoir » n'est pas confirmé (« Plus tard » seulement après un échec
  réseau). Seule l'autrice écrit ces colonnes ; un nouveau commentaire de
  Chaima vide `avis_lu_le`.
- **Projet pro bono** (04/12/2026) : honoraires (`projects.budget`) à 0 MAD
  ou non saisis → `s33EstProBono(p)` ; sa carte dans Projets est rose doux
  (classe `pro-bono`, étiquette « PRO BONO », couleurs `--bono-*`, aussi en
  mode nuit). Aucune colonne en base.
- **Page Projets — groupes** (10/12/2026, demande de Chaima : les R+1 / R+2
  prenaient trop de place) : dans la vue Cartes, les petits immeubles et les
  projets d'intérieur sont réunis en bas, dans des groupes repliés
  (`S33_PROJ_GROUPES`, `s33GroupeProjet(p)`, rendu par
  `s33ProjGroupesHTML()` dans `#proj-groupes`) : `r12` = le nom contient
  « R+1 » ou « R+2 » et rien de plus haut (un « lotissement en R+2 et R+3 »
  reste en haut), **sauf les villas**, qui restent en haut même en R+1 (choix
  de Chaima : type « Villa », ou le mot « villa » dans le nom) ; `interieur` =
  type « Intérieur » (`PROJECT_TYPES`). Un
  projet épinglé reste en haut. Avec un filtre, une recherche ou dans les
  archives, tout reste à plat (`s33ProjGrouper()`). Les groupes ouverts sont
  retenus sur l'appareil (`s33_proj_groupes`). Aucune colonne en base.
- **Projet livré** (10/12/2026) : bouton « Livré » de la fiche projet (admin)
  → `s33ProjetLivre(id)` : `archived: true` et `livraison_date` = aujourd'hui,
  en une seule écriture (un échec se dit, le projet reste actif).
  `s33ProjetEstLivre(p)` (archivé, date de livraison passée) donne
  l'étiquette « LIVRÉ ». « Restaurer » (`archiveProject`) le fait revenir.
- **Jours d'absence** (10/12/2026) : page Équipe → onglet « Absences » (admin
  et co-admins). Une absence = une ligne `conges` au statut `'absence'`,
  notée par l'admin : ce n'est pas une demande de congé (ni « en attente »,
  ni calendrier, et la personne ne la voit pas dans ses demandes — toute
  liste de congés écarte ce statut). `s33AbsencesHTML()`,
  `s33AbsenceNoter()`, `s33AbsenceSupprimer(id)` ; jours comptés du lundi au
  samedi (`s33AbsJours`). Aucune colonne en base.
- **Concours — fichiers** (18/12/2026, demande de Chaima : il fallait sortir
  de l'app pour compresser une plaquette) : le stockage refuse plus de 50 Mo
  par fichier (seau `admin-docs`). Un PDF de plus de 49 Mo
  (`S33_CO_MAX_OCTETS`) est compressé par l'app au moment où on le joint
  (`coHandleFile` → `s33CompresserPdfSous(file, octetsMax, onProgress)`) :
  chaque page est redessinée en JPEG à la meilleure qualité qui tient sous la
  limite (une part par page, puis la place restante remonte les pages les
  plus compressées), au format de la page d'origine ; le texte devient une
  image ; 300 pages au plus. « Enregistrer » attend la fin ; une case
  décochée, un autre fichier choisi ou la fenêtre fermée arrêtent la
  compression. Un fichier pas parti ou une écriture refusée ne s'annonce pas
  « Ajouté » : la fenêtre reste ouverte, le fichier reste en attente, et le
  2e essai modifie le concours déjà créé (`co-edit-id`) au lieu d'en créer un
  autre.
- **Une seule limite de poids** : `S33_STOCKAGE_MAX_OCTETS` (49 Mo, sous les
  50 Mo du stockage), pour les Concours, les documents d'un projet et les
  vidéos. Jusqu'à cette limite un fichier part tel quel ; au-delà, un PDF est
  compressé par l'app, une vidéo est refusée avec ce motif.
- **Documents d'un projet — PDF** (22/12/2026) : un PDF s'ajoute tel quel, tout
  de suite, sans fenêtre ni question (`s33HandleUploadFile`, `s33HandleBatch` →
  `s33PdfPourEnvoi`), et part au stockage sans passer par du base64
  (`window._s33UploadBlob`). Au-delà de la limite : compression seule, la zone
  montre « Compression… page i sur n ». Il n'y a plus de fenêtre « PDF
  volumineux » ni de `s33CompresserPdf` : cette fenêtre s'ouvrait **derrière**
  « Ajouter un fichier » (z-index 9999 sous 10000) et l'envoi l'attendait pour
  toujours — du 25/10 au 22/12/2026, aucun PDF de plus de 4 Mo n'a pu être
  ajouté à un projet, sans aucun message.
- **Modèles de projet par défaut** : seule l'admin les crée
  (`seedDefaultsIfEmpty`) ; un compte qui ne voit pas les modèles faisait six
  créations refusées à chaque ouverture.
- **Annonce à l'ouverture** (06/12/2026) : une notification `type: 'annonce'`
  non lue s'ouvre en grand à la connexion (`s33AnnonceAuDemarrage`), une seule
  fois : « Parler à Samia » / « Voir » (selon `link_page`) ou « Plus tard » la
  marquent lue. Elle attend que les autres fenêtres soient fermées. Pour
  prévenir quelqu'un : insérer une notification `annonce` pour son `user_id`.
- **Heures travaillées** : `s33HeuresFusionnees()` — le chrono et le rapport du
  même jour décrivent le même travail ; on garde le plus grand des deux, on
  n'additionne jamais.

## Légèreté (données mobiles, base)
- **Fichiers** : toujours dans le stockage (`file_path`), **jamais** dans la
  colonne `media.data` en base64 (c'est ce qui avait gonflé la base à 175 Mo).
  Si le dépôt échoue, on le dit ; on ne met pas le fichier dans la table.
- **Photos** : `s33AllegerPhoto(dataUrl, mime)` (2560 px, JPEG 0,82) puis
  `s33VignettePhoto(data)` → colonne `thumb`, fabriquée à l'envoi.
- **Photos d'un fournisseur** : table `mat_supplier_photos` (chemin, vignette,
  légende), fichier dans le stockage `fournisseurs/<id>/` ; envoi par
  `s33FsEnvoyer(supId, fichiers)` (pas de ligne sans dépôt réussi).
- **Boucles réseau** (`setInterval`) : ne rien faire quand `document.hidden`
  (app en arrière-plan) ; ne demander que le nouveau (ex. messages :
  `created_at=gt.<dernier>`).
- **Session** : « Rester connectée » garde le seul jeton de renouvellement
  (`s33_session`), jamais le mot de passe ; `logout()` l'efface.
- Journaux techniques : vidés chaque nuit après 7 jours (`s33_purger_journaux`).
  `cron.job_run_details` et `net._http_response` appartiennent à Supabase :
  supprimer des lignes ne rend pas la place, seul `truncate` la rend (fait le
  05/12/2026 : base de 168 Mo à 38 Mo, après le courriel « Disk IO Budget »).
- **Serveur Supabase** : offre **Pro** (vérifié le 10/12/2026 ; l'écrire
  « gratuite » était une erreur). La taille du serveur ne suit pas l'offre
  toute seule : restée la plus petite (« Nano », 0,5 Go de mémoire) après le
  passage en Pro, elle répondait en 1 à 2 secondes par demande. Chaima l'a
  passée à « Micro » (1 Go) le 10/12/2026 dans « Compute and Disk » (une
  minute d'arrêt). Pas de tâche planifiée qui réveille une
  fonction serveur chaque minute pour rien : la condition se vérifie en SQL
  dans la commande cron.
- **Ouverture et serveur muet** (10/12/2026, après le blocage du serveur des
  8 et 9 décembre) :
  - **Connexion** (`login()`) et reprise de session (`s33ReprendreSession()`) :
    une seule demande à la fois, bouton désactivé, délai d'attente, message
    « Le serveur ne répond pas » (jamais d'attente muette : on retouchait le
    bouton, 35 demandes en une minute).
  - **Renouvellement du jeton** : `refreshSupabaseToken()` est partagé par
    tous les appels (un seul à la fois) ; `sbFetch` renouvelle un jeton expiré
    avant d'envoyer.
  - **Lectures** (`sbFetch` en GET) : jusqu'à 24 à la fois quand le serveur
    répond bien (`S33_LECTURES_MAX` : l'ouverture part d'un coup, chaque
    demande coûtant surtout son aller-retour réseau), 6 à la fois pendant une
    minute dès qu'une lecture échoue ou met plus de 4 s
    (`S33_LECTURES_PRUDENT`) ; coupe-circuit (`s33ServeurCoupe()` : 4 échecs
    du serveur en 30 s sur au moins 2 tables → les lectures échouent tout de
    suite pendant 15 s). Les écritures ne passent pas par la file. Toute
    lecture passe par `sbFetch` / `sbGet` / `sbGetAll`, pas par un `fetch`
    direct.
  - **Pas de demandes l'une après l'autre à l'ouverture** : ce qui peut partir
    ensemble part ensemble. `sbGetAll` demande le nombre total de lignes avec
    la première page (`Prefer: count=exact` → `opts.total`), puis les pages
    manquantes ensemble, sans page vide ; `pagesPrevues` (documents :
    `s33_n_media`, retenu sur l'appareil) les fait partir avec la première.
    Les prospects et les modèles de projet partent en même temps que
    `loadDB()` (lectures strictes : un échec garde la liste).
  - **`loadDB()`** : une table qui ne répond pas **garde ses données** (jamais
    de liste vide à la place) ; résultat dans `window._s33ChargementOk` ;
    rien de lu au premier chargement → écran `s33EcranServeurMuet()` avec
    « Réessayer », pas une app vide. `logout()` vide `db` (`s33DbVider()`) :
    rien ne reste pour la personne suivante sur le même poste.
  - **Rien de lourd à l'ouverture** : les PV de chantier ne se chargent qu'à
    l'entrée dans « Mes chantiers » (`loadAll()` du module, sans leurs
    photos) ; les photos d'un PV ne sont lues qu'en l'ouvrant
    (`pvComplet(id)`) ; le compteur « à valider » de l'admin est une lecture
    des seuls identifiants (`compterAttente()`).
- **Règles d'accès (RLS)** : dans une politique, une fonction s'écrit toujours
  `(select public.s33_voit('…'))`, `(select public.s33_is_admin())`,
  `(select auth.uid())` : sans le `select`, elle est recalculée pour chaque
  ligne lue (migration `20261210_alleger_regles.sql`).

## Droits de l'équipe
- Chaque personne voit des **sections** (réglées par l'admin dans l'onglet
  Équipe). Une seule règle : `s33PeutVoir(section)` dans l'app, sa copie
  `s33_voit(section)` dans la base. Les pages réservées (`S33_PAGES_RESERVEES`)
  ne s'ouvrent pas par un lien direct.
- La base applique ces règles par des politiques **restrictives** (elles
  retirent des droits) : factures/échéances → `invoices`, devis → `devis`,
  charges/entrées → `finance`, documents administratifs → `administratif`,
  salaires → admin et co-admins (`s33_is_admin()`), suppression définitive
  de factures, devis, projets, clients → admin seule (`s33_admin_principale()`).
- **Accès limité (stagiaire)** (08/12/2026) : `permissions.acces_limite = true`
  (case « Stagiaire : accès limité » de Profil → Équipe, à la création ou à la
  modification ; les autres droits sont alors vides). App : `s33AccesLimite()`,
  pages `S33_PAGES_LIMITEES` (rapport, messagerie, concours, taches), le reste
  mène à Mon Rapport (`navigate`), menus cachés par `body.s33-limite` (CSS),
  pas de Samia ni de recherche. Base : `s33_acces_limite()` et politiques
  restrictives `s33_limite_*` (clients, contacts, prospects, documents,
  matériaux, PV, agenda, portail… et `storage.objects`). Elle garde les
  projets (nom dans son rapport et ses tâches). **Toute nouvelle table de
  données métier reçoit aussi sa politique `s33_limite_<table>`**, écrite
  `not (select public.s33_acces_limite())`.
- `team_members` : seule l'admin change rôles, droits et comptes (déclencheur
  `s33_garde_equipe`) ; chacune peut changer son nom et son poste ; `<` `>`
  refusés dans un nom.
- Ne pas supprimer de politique avec DROP (Supabase demande une confirmation) :
  ajouter une politique restrictive, ou `alter policy`.

## Fonctions serveur
Chaque fonction vérifie qui l'appelle :
- `admin-users` : admin connectée uniquement.
- `ai-proxy` (Samia, 05/12/2026) : membre connecté ; IA **gratuite Groq**
  (plus d'OpenRouter payant). Clé : secret `GROQ_KEY` s'il existe, sinon la
  ligne `groq` du coffre `s33_cles_internes` (table fermée à tous sauf au
  serveur ; Chaima a donné la clé et demandé que je la range, 06/12/2026).
  Le serveur choisit le modèle, essayés dans l'ordre (texte : gpt-oss-120b,
  qwen3.8-27b, gpt-oss-20b ; photo : qwen3.8-27b — les modèles proposés par
  Groq le 06/12) ; on passe au suivant si l'un est saturé (limite gratuite :
  8 000 jetons par minute et 1 000 demandes par jour, par modèle), trop petit
  ou retiré. `GET ?verif=1` (sans session) : clé acceptée ? modèles
  disponibles (`tous`) ?
- **Samia — ce qu'elle sait** : un résumé calculé par l'app
  (`_s33SamiaResume`, `_s33SamiaAgenda`, `_s33SamiaExtras` pour les échéances
  d'honoraires et les réserves), jamais des listes brutes coupées : l'offre
  gratuite limite la taille par minute (environ 8 000 jetons pour le meilleur
  modèle). L'équipe n'a jamais les finances. Échange limité à environ
  19 500 caractères, invite comprise (12 derniers messages au plus) ; le
  Copilote Chantier part avec une invite courte et sa seule demande. Une photo
  est réduite à 1 600 px. La réponse s'affiche échappée (`formatMsg`), sans
  emoji ni réflexion `<think>`.
- `send-push` : membre connecté ou autre fonction serveur ; le lien de la
  notification reste sur le site.
- `devis-sign`, `pv-sign` : la signature doit être une vraie image base64.
  `devis-sign` (v7) renvoie aussi le cachet du cabinet et la signature du
  cabinet, pour la page et le PDF du client.
- `brief-client` : réponses du questionnaire client (`brief.html?b=<jeton>`),
  écrites par jeton ; la table `client_briefs` n'est pas ouverte sans compte.
- `client-portal` : espace client par jeton (`?portal=`) ; v13 : abonnement
  du téléphone du client aux notifications (`push_subscribe`,
  `push_unsubscribe` → table `portal_push_subscriptions`, écrite par le
  serveur seul). Code dans le dépôt depuis la v13. v14 : le jeton peut être
  celui d'un client (`clients.portal_token`) → liste de ses projets
  (`{ espace }`) ; `projet=<id>` ouvre l'un d'eux (même client, sinon 404) ;
  `liste=1` revient à la liste ; la réponse d'un projet donne `mes_projets` ;
  l'abonnement vaut pour tous les projets du client. v15 : une pièce envoyée
  par le client (`upload_piece`, PDF/JPEG/PNG vérifiés sur leurs premiers
  octets) va dans le stockage `proj/<id>/Pieces_client/`, avec la vignette
  fabriquée par la page ; jamais dans `media.data` ; dépôt raté → rien écrit.
- `send-push` : `portal_project_id` vise les téléphones des clients d'un
  projet (jamais mélangés avec ceux de l'équipe) ; adresses périmées retirées.
- **Prévenir un client** : `s33PrevenirClient(projetId, noms)` (envois
  groupés). Un document ajouté dans un dossier que le client voit déjà en
  entier lui est partagé tout seul (`s33PartageAuto`), sauf PDF de PV, état
  de panneau et pièces envoyées par le client.
- `facture-client` : public, lecture seule ; un jeton (`invoices.share_token`)
  → la facture (sans identifiant ni téléphone), le client, le projet et le
  cachet du cabinet.
- `send-reminders` (v2, 05/12/2026) : rappels des événements du calendrier.
  La tâche cron `send-reminders-every-minute` (lundi au samedi, 7 h–19 h au
  Maroc ; toutes les 5 minutes depuis le 10/12/2026, le nom n'a pas changé :
  un rappel peut arriver jusqu'à 5 minutes après l'heure) ne l'appelle que si
  `s33_rappels_dus()` renvoie un événement.
  La fonction calcule l'heure avec `Africa/Casablanca`, que la base croit
  encore à UTC+1 : un rappel part une heure plus tôt que prévu. Chaima a
  choisi de **ne pas y toucher** (10/12/2026) : ne pas corriger sans le lui
  redemander.
  L'événement est réservé (`reminder_sent_at`) avant l'envoi : pas de
  doublon. Push + notification dans l'app (`link_page: 'calendar'`).
- `rappel-rapports` : rappels du rapport du jour (17 h et 20 h) et de la
  veille (9 h 30), du lundi au samedi, aux collaboratrices qui ne l'ont pas
  rempli. Tâches cron `rappel-rapport-matin` (`30 9`), `rappel-rapport-17h`
  (`0 17`) et `rappel-rapport-20h` (`0 20`), en UTC = heure du Maroc ;
  remises à ces heures le 10/12/2026 (choix de Chaima : depuis le changement
  d'heure de septembre elles passaient une heure plus tôt). On change un
  horaire par `cron.alter_job(jobid, schedule := '…')`, sans recopier la
  commande (elle contient une clé de garde).
- `lien-court` : public, lecture seule ; un code de 10 à 12 lettres et
  chiffres → le lien complet si un seul jeton commence par ce code (pour
  `espace` : jeton d'un projet ou d'un client) ; pour un
  devis, `DEV-019` → son lien de signature s'il a déjà été partagé ; sinon 404.

## Règles à respecter
- **Aucun secret dans le dépôt ni dans l'app** (le dépôt est public) : mots de
  passe, clés d'API, clés de garde. Les secrets vont dans les secrets des
  fonctions Supabase, saisis par Chaima dans le tableau de bord.
- Tout texte venant de l'extérieur (client, signataire, artisan, nom saisi)
  s'affiche échappé (`escHTML`). Cela vaut pour tout champ lu dans la base
  (nom, notes, téléphone, catégorie, lien…), y compris dans un `title`, un
  `alt`, un `href` ou un `value` (passage complet du 10/12/2026).
  - `escHTML` protège `& < > "`, **pas l'apostrophe** : un attribut s'écrit
    toujours entre guillemets doubles.
  - Dans un `onclick="…"`, un texte saisi ne s'écrit jamais entre apostrophes,
    ni avec `replace(/'/g, …)` : le navigateur décode les entités avant de
    lire le JavaScript (un dossier « Plans d'exécution » ne s'ouvrait plus,
    un document « Titre d'occupation.pdf » ne se téléchargeait plus). On
    passe un identifiant (`downloadDocById(id)` retrouve le nom tout seul),
    ou `s33JsArg(texte)`, qui rend une chaîne JavaScript complète :
    `onclick="s33OpenFolder(' + p.id + ',' + s33JsArg(f.name) + ')"`.
  - Les aides locales des pages publiques (`esc`, `escT`) protègent aussi les
    guillemets : elles servent dans des attributs.
- **Fenêtres superposées** : une fenêtre qui s'ouvre par-dessus une autre doit
  être **devant**, et cela se vérifie à l'écran (capture ou
  `document.elementFromPoint`), pas seulement dans la page. Les fenêtres de
  projet (`.s33-modal-backdrop`) sont à `z-index: 10000` ; la visionneuse
  d'image (`#lightbox`) à 10050 ; le message du bas (`.toast`) à 100000. Une
  fenêtre à 9999 ouverte depuis un dossier de projet est invisible (c'est ce
  qui a caché « PDF volumineux », et la visionneuse d'image jusqu'au 22/12/2026).
- **Aucun emoji dans l'interface** : icônes Material Symbols uniquement.
- Interface en **français** ; montants en **MAD**.
- Pas de dépendance externe ajoutée, pas d'outil de compilation.
- Pas d'abonnement payant à une API d'IA ; les messages WhatsApp (`wa.me`)
  sont préparés, jamais envoyés automatiquement.

## Vérifications avant publication
- Syntaxe de chaque bloc `<script>` de `index.html` et de `sw.js` :
  `node _tests/syntaxe.js`.
- Tests rangés dans `_tests/` (rien n'est envoyé au vrai serveur) :
  `node _tests/smoke.js` (chaque page s'ouvre sans erreur, admin / membre /
  accès limité), `node _tests/faire-pdf.js` puis `node _tests/test-docs-pdf.js`
  et `node _tests/test-concours.js`. Un nouveau test s'ajoute là, pas dans un
  dossier temporaire : ceux d'avant le 22/12/2026 ont été perdus avec la
  machine de la session.
- Après la mise en ligne : l'action GitHub Pages est verte, et le fichier
  servi sur `client.studio33.ma` contient le nouveau `S33_BUILD`.
