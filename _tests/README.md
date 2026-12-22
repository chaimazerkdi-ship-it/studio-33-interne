# Tests de Studio 33 Manager

Ces scripts ouvrent l'app dans un navigateur (Playwright) et remplacent le
serveur par un simulateur : **rien n'est envoyé au vrai serveur**, les données
sont inventées. Le dossier commence par `_` : il n'est pas publié sur le site.

```
node _tests/syntaxe.js          # syntaxe de chaque bloc <script>, de sw.js…
node _tests/smoke.js            # chaque page s'ouvre sans erreur (admin, membre, accès limité)
node _tests/faire-pdf.js        # fabrique les gros PDF d'essai (une fois)
node _tests/test-docs-pdf.js    # documents d'un projet : PDF, photos, vidéos, fenêtres
node _tests/test-concours.js    # Concours : compression d'un PDF de plus de 49 Mo
```

- `lib.js` : simulateur (comptes, tables, stockage) et ouverture de l'app.
- Les bibliothèques (pdf.js, jsPDF), les PDF d'essai et les captures vont dans
  un dossier temporaire (`S33_TESTS_CACHE`, par défaut `<tmp>/s33-tests`).
- Un scénario seul : `node _tests/test-docs-pdf.js quatre`.
- Un nom de fichier avec accent se passe en tampon
  (`setInputFiles({ name, mimeType, buffer })`) : sans langue réglée sur la
  machine, Playwright n'ouvre pas un chemin accentué et le fichier n'est pas
  choisi du tout.
