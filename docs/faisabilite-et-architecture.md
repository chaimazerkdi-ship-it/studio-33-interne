# Cabinet augmenté — faisabilité, architecture, étapes

*29/11/2026. Trois sortes d'affirmations : **[vérifié]** (lu dans le code, la
base ou une source), **[estimé]**, **[à confirmer]** (pas pu être vérifié).*

## 1. Décision d'architecture : on prolonge Studio 33 Manager

Le cabinet a déjà une application en service (client.studio33.ma, Supabase).
Une grande partie de la demande y existe. Construire un second système
voudrait dire deux bases, deux connexions, des données recopiées. On ajoute
donc des modules à l'existant.

```
 Postes Windows ──(agent S33-Poste)──┐
 Téléphone de Nadia ──(app, audio)───┤
 Emails Rokhas ──(transfert)─────────┼──▶ fonctions serveur Supabase ──▶ base + stockage
 iPhone / ordinateur de Chaima ──────┘         │                            │
        ▲                                      ▼                            │
        └────────── app (tableau de bord, alertes, Samia) ◀─────────────────┘
```

- **Base, comptes, fichiers** : Supabase, projet existant. [vérifié] base 164 Mo,
  stockage 2 Go.
- **Serveur** : fonctions Supabase (déjà 11 en service). Pas de machine à
  administrer.
- **IA** : OpenRouter, déjà branché pour Samia (paiement à l'usage, pas d'abonnement).
- **Agent Windows** : un seul `.exe` (Go), sans rien d'autre à installer.

## 2. Ce qui existe déjà [vérifié dans le code]

| Besoin | Dans l'app aujourd'hui | Manque |
|---|---|---|
| Projets, phases | ESQ, APS, APD, EXE, Chantier ; responsables ; tâches ; budgets par phase | phases Autorisation et Livraison ; livrables ; blocages ; dates de passage de phase |
| Heures | chrono + rapports journaliers, fusionnés sans double compte | la mesure automatique (agent) |
| Finances | factures, échéancier d'honoraires, paiements partiels, relances WhatsApp préparées, charges, trésorerie prévisionnelle, rentabilité par projet, salaires | barème en place 30/20/15/15/15/5 et non 30/30/40 ; relances proposées d'office |
| Réunions | comptes-rendus (décisions, actions), PV de chantier signés, dictée | enregistrement audio, transcription, résumé automatique |
| Rokhas | le seul numéro du dossier (23 projets en ont un) | tout le suivi |
| Fichiers | documents par projet, partage client | versions des plans, fichiers des postes |
| Agenda | agenda complet, types d'événements, rappels | — |
| Alertes | notifications + push téléphone | alertes de direction calculées chaque jour |
| Assistant | Samia (questions, quelques actions) | accès aux nouvelles données ; réponses « faits / estimations / manques » |
| Sécurité | comptes, droits par section appliqués par la base, journal d'actions, sauvegarde quotidienne | journal des connexions ; politique de conservation écrite |
| Agent Windows | rien | tout (module 1, écrit) |

## 3. Faisabilité, module par module

### 3.1 Agent Windows — faisable, écrit
- Logiciel au premier plan, fichier ouvert, temps actif / sans saisie, fichiers
  créés-modifiés-supprimés, file d'attente hors ligne, erreurs remontées :
  **fait**, 16 tests. Détail dans `poste/LISEZ-MOI.md`.
- **Limite honnête** : jamais lancé sur un vrai Windows. Le premier poste est un essai.
- Programme non signé → avertissement Windows à l'installation, faux positif
  antivirus possible [vérifié : fréquent pour ce type de programme].

### 3.2 Archicad 26 — ce que l'API permet vraiment
- API officielle (JSON/Python) : éléments, propriétés, mises en page, jeux de
  publication. **Elle ne donne ni le chemin du projet ouvert, ni « ce qui a
  changé depuis telle date ».** [vérifié]
- Extension gratuite **Tapir** : chemin du projet, et liste des éléments
  nouveaux/modifiés/supprimés *depuis l'ouverture du fichier* (perdu à la
  fermeture ; éléments 2D parfois absents). Présence de ces commandes dans la
  version pour Archicad 26 : [à confirmer sur un poste].
- Extension sur mesure en C++ (événement « enregistré », suivi fin des
  éléments) : possible, inscription développeur gratuite, mais plusieurs
  semaines de travail et une maintenance à chaque version d'Archicad.
- **Choix** : étape 1 sans rien installer dans Archicad (nom du fichier +
  chaque enregistrement). Étape ultérieure : essai de Tapir pour dire « 42
  murs modifiés au R+1 ». Pas d'extension C++.

### 3.3 Fichiers centralisés — faisable, avec une règle stricte
- Graphisoft déconseille de travailler dans un dossier synchronisé (Dropbox,
  OneDrive, Drive) : risques de corruption à l'enregistrement. [vérifié]
- **Donc pas de synchronisation.** Le PLN reste sur le disque local ; l'agent
  en envoie une **copie** quand il est enregistré et stable, en lecture seule.
  La copie centrale n'est jamais réécrite sur le poste sans geste humain.
- Versions, doublons (même empreinte), restauration (retélécharger une
  ancienne version) : découlent de l'empreinte déjà calculée.
- Conflits entre PLN : sans BIMcloud on ne peut pas **empêcher** deux
  personnes de modifier deux copies du même projet ; on peut le **détecter**
  (même projet, deux postes, même période) et alerter aussitôt.
- Copier un PLN ouvert dans Archicad est-il toujours sûr ? [à confirmer par
  un essai sur un poste] — l'agent attend déjà 90 s de stabilité.
- **Volume inconnu** : l'étape 1 (noms et tailles seulement) le mesurera en
  une semaine. On choisira alors quoi copier et combien de versions garder.

### 3.4 Réunions et visites — faisable ; qualité du darija à tester
- Enregistrement depuis le téléphone dans l'app, envoi au stockage, note
  vocale courte : faisable.
- Transcription : pas de comparatif public fiable pour le darija mêlé de
  français. [vérifié] Trois modèles à essayer sur **10 minutes de vos vraies
  réunions** avant de choisir (coût de l'essai : quelques centimes).
- Résumé, décisions, modifications, engagements, tâches proposées, échéances,
  compte-rendu client : faisable avec l'IA déjà branchée. Tout arrive en
  **proposition à valider**, jamais écrit d'office dans un projet.
- **Consentement** : enregistrer des paroles sans accord est un délit (Code
  pénal, art. 447-1). L'app demandera de confirmer l'accord de chacun avant
  de démarrer, et le notera dans le compte-rendu.

### 3.5 Rokhas — pas d'API ; pas de robot sur le compte
- Aucune API publique ou partenaire trouvée. [vérifié : non trouvé chez Ribatis]
- La connexion passe par le module de signature Karaz ESign / clé Barid
  eSign. Aucune condition d'utilisation n'autorise un accès automatisé.
  [à confirmer : rokhas.ma n'était pas joignable depuis ici]
- **Je ne recommande pas d'automatiser le compte du cabinet** : compte
  professionnel nominatif, signature électronique, loi 07-03.
- Ce qui est possible, par ordre :
  1. **Suivi dans l'app** : pour chaque dossier, référence, statut, avis de
     chaque membre de commission, pièces manquantes, modifications demandées,
     autorisation, historique daté. Saisi par Oumaima d'après Rokhas ; l'app
     relance quand un dossier n'a pas bougé.
  2. **Emails de Rokhas transférés** à une adresse du cabinet et lus
     automatiquement. Dépend de ce que ces emails contiennent [à confirmer :
     il me faut deux ou trois exemples réels].
  3. **Demande écrite à Ribatis** (support@rokhas.ma) d'un accès pour
     architectes. Je prépare la lettre.

### 3.6 Agent de direction — faisable
- Chaque nuit, des requêtes fixes sur la base (pas l'IA) calculent les
  anomalies : dossier immobile, décision client non reprise dans un plan,
  échéance dépassée, facture en retard, poste silencieux, rapport qui ne
  correspond pas à l'activité mesurée.
- Samia rédige à partir de ces résultats, en trois rubriques : faits
  vérifiés, estimations, informations manquantes.
- L'avancement d'un projet n'est jamais déduit du temps passé : il vient des
  livrables validés et de la phase.

### 3.7 Sécurité et loi 09-08
- Déjà en place : comptes Supabase, droits par section appliqués par la base,
  stockage fermé sans compte, sauvegarde quotidienne, chiffrement en transit
  et au repos (Supabase).
- Pour l'agent : jeton par poste (la base n'en garde que l'empreinte), écriture
  réservée au serveur, chaque personne voit ses propres données.
- **Obligations de Chaima** (ma lecture de la loi, pas un avis juridique) :
  information écrite préalable de chaque collaboratrice (art. 5) —
  modèle dans `docs/information-collaboratrices.md` ; déclaration à la CNDP
  avant mise en service (art. 12 ; amende de 10 000 à 100 000 DH sinon) ;
  durée de conservation fixée (12 mois proposés pour le détail).

## 4. Étapes (une version qui marche à chaque étape)

1. **Postes** — agent + réception + page « Postes » et « Mon poste ». *Écrit,
   en attente d'accord.* Essai sur un poste, puis les autres.
2. **Projets** — phases Autorisation et Livraison, livrables, blocages, dates
   de passage ; heures mesurées à côté des heures déclarées.
3. **Rokhas** — suivi dans l'app, relances ; emails si exploitables.
4. **Réunions** — enregistrement, transcription, propositions à valider.
5. **Direction** — alertes nocturnes, Samia en trois rubriques, relances
   d'impayés préparées.
6. **Fichiers centraux** — copies versionnées, restauration, alerte de conflit.
7. **Finances** — barème 30/30/40 si confirmé, rentabilité avec heures mesurées.

## 5. Coûts récurrents [estimé]

| Poste | Coût |
|---|---|
| Supabase | inchangé (offre actuelle [à confirmer] ; l'offre Pro, 25 USD/mois, inclut 100 Go de fichiers) |
| Transcription | 0,04 à 0,36 USD par heure d'audio ; 20 h par mois : moins de 8 USD |
| IA (résumés, alertes) | quelques USD par mois, sur le compte OpenRouter existant |
| Fichiers centraux au-delà de 100 Go | environ 0,02 USD par Go et par mois |
| Signature du programme Windows | facultatif, 150 à 380 USD par an |

## 6. Ce qui ne sera pas fait
Enregistreur de frappe, captures d'écran, surveillance cachée, contournement
de CAPTCHA ou de sécurité, action administrative sans validation humaine,
message envoyé à un client sans validation.
