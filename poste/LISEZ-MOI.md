# Agent des postes de travail (Windows)

Petit programme (`S33-Poste.exe`, un seul fichier, aucun autre logiciel à
installer) qui tourne sur chaque ordinateur du cabinet.

## État au 29/11/2026
- Écrit, compilé pour Windows, logique testée (16 tests automatiques).
- **Jamais encore lancé sur un vrai ordinateur Windows** : la partie qui parle
  à Windows (fenêtre active, inactivité, démarrage automatique) n'a pas pu
  être essayée ici. Le premier poste installé est un essai.
- **Pas encore en service** : les tables (`supabase/migrations/20261129_postes_de_travail.sql`)
  et la fonction `agent-poste` attendent l'accord de Chaima.

## Ce qu'il transmet
- Le logiciel professionnel au premier plan (liste dans `agent/logiciels.go`)
  et le nom du fichier ouvert, lu dans le titre de la fenêtre.
- Temps actif / temps sans saisie (aucune action depuis 3 minutes), par
  tranches de 5 minutes.
- Fichiers `pln, pla, tpl, mod, dwg, dxf, skp, layout, pdf, ifc, bimx, rvt, 3dm`
  créés, modifiés, supprimés : chemin, taille, date, empreinte SHA-256
  (c'est elle qui permet l'historique des versions et le repérage des doublons).
  **Le contenu des fichiers n'est pas envoyé** dans cette version.

## Ce qu'il ne fait pas
- Aucune touche lue, aucune image d'écran, aucun site web.
- Un programme hors liste est compté « autre », sans nom ni titre.
- Téléchargements, AppData, dossiers système : jamais parcourus.
- Aucun fichier modifié, déplacé ou supprimé. Un fichier n'est lu que s'il n'a
  pas bougé depuis 90 secondes, et ouvert de façon à ne jamais gêner
  l'enregistrement d'Archicad ou d'AutoCAD.

## Installer sur un poste (quand le module sera en service)
1. Dans l'app : Équipe → Postes → Ajouter un poste → choisir la personne.
   Le fichier téléchargé s'appelle `S33-Poste-XXXXXXXX.exe` (le code, valable
   48 h et une seule fois, est dans le nom : ne pas renommer).
2. Double-clic sur le poste de la personne. Windows peut afficher « Windows a
   protégé votre ordinateur » : *Informations complémentaires* → *Exécuter
   quand même* (le programme n'est pas signé, voir plus bas).
3. Une fenêtre explique à la personne ce qui est collecté ; elle clique OK.
4. C'est tout : le suivi démarre et redémarre avec Windows. Aucun droit
   d'administrateur n'est demandé.

Retirer : dossier `%LOCALAPPDATA%\Studio33\Poste` → `Désinstaller`, ou dans
l'app, Postes → Retirer (l'agent s'arrête au prochain envoi).

## Sans Internet
Tout est gardé dans `file.json` (jusqu'à 60 000 informations, environ trois
semaines) et part au retour de la connexion. Un envoi reçu deux fois n'est
compté qu'une fois. `journal.txt`, dans le même dossier, dit ce que l'agent a fait.

## Erreurs signalées
À chaque battement (5 min) le poste dit : nombre d'informations en attente,
perdues (file pleine), fichiers illisibles, dernière erreur. Un poste
silencieux se voit à `postes.dernier_contact`.

## Limites connues
- Lumion en rendu : pas de saisie, donc compté « sans saisie » avec le
  logiciel Lumion. Ce n'est pas de l'absence.
- Enscape tourne dans Archicad ou SketchUp : son temps est compté avec eux.
- Le format exact du titre de fenêtre d'Archicad 26 et les noms de programmes
  sont à confirmer sur un poste (la liste se corrige dans `logiciels.go`).
- Programme non signé : avertissement SmartScreen à l'installation, et un
  antivirus peut le signaler à tort. Un certificat de signature coûte environ
  150 à 380 USD par an ; inutile pour cinq postes installés à la main, sauf
  si Defender le bloque.

## Modifier
`sh poste/construire.sh` : vérifie, teste, compile. Zéro dépendance externe.
