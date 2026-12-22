// Documents d'un projet (22/12/2026) : un PDF de plus de 4 Mo ne s'ajoutait
// plus — la fenetre « PDF volumineux » s'ouvrait derriere « Ajouter un
// fichier ». Desormais un PDF part tel quel jusqu'a 49 Mo, et l'app le
// compresse elle-meme au-dela.
// Serveur simule (lib.js), gros PDF d'essai (node _tests/faire-pdf.js d'abord).
// Usage : node _tests/test-docs-pdf.js [scenario ...]
const fs = require('fs');
const crypto = require('crypto');
const { monde, ouvrir, navigateur, verif, PDFS: PDF, SORTIE } = require('./lib.js');
const LIMITE = 49 * 1024 * 1024;
const ORDI = { width: 1280, height: 800 }, TEL = { width: 390, height: 844 };
const { R, v, bilan } = verif();
const bilanCompte = () => R.ok + R.ko;
const notes = [];
const taille = f => fs.statSync(PDF + '/' + f).size;
const empreinte = f => crypto.createHash('sha256').update(fs.readFileSync(PDF + '/' + f)).digest('hex');
const mb = o => (o / 1048576).toFixed(1) + ' MB';
const DOSSIER = 'Plans / Coupes / Façades';
const IMAGE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync(PDF + '/croquis.png', IMAGE);       // en fichier : Playwright ne melange pas chemins et tampons

async function page0(b, vp, qui, media) {
  const m = monde(qui || 'admin');
  if (media) m.data.media = media;
  const o = await ouvrir(b, m, { vp });
  // Journal : chaque image fabriquee par une compression, chaque message du bas
  await o.page.evaluate(() => {
    window.__jpeg = []; window.__toasts = []; window.__zone = [];
    const tb = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(cb, type, q) { window.__jpeg.push({ w: this.width, h: this.height, q: q }); return tb.call(this, cb, type, q); };
    const t = document.getElementById('toast');
    new MutationObserver(() => { const x = t.textContent; if (window.__toasts[window.__toasts.length - 1] !== x) window.__toasts.push(x); }).observe(t, { childList: true, characterData: true, subtree: true });
  });
  return Object.assign(o, { m });
}
// Comme a la main : fiche du projet, volet des documents, dossier, « Ajouter un fichier »
async function versDossier(page, projId, nom) {
  await page.evaluate(id => openProjectDetail(id), projId);
  await page.waitForSelector('.s33-folder-tile', { state: 'attached', timeout: 10000 });
  await page.evaluate(() => { const acc = document.querySelector('.s33-folder-tile').closest('.pj-acc'); if (acc && acc.querySelector('.pj-acc-body').style.display === 'none') acc.querySelector('.proj-tasks-header').click(); });
  await page.click('.s33-folder-tile:has(.s33-folder-name:text-is("' + nom + '"))');
  await page.waitForSelector('#s33-folder-view-modal');
}
async function ajouter(page) {
  await page.click('#s33-folder-view-modal button:has-text("Ajouter un fichier")');
  await page.waitForSelector('#s33-upload-modal');
  await page.evaluate(() => {
    window.__zone = [];
    const z = document.getElementById('s33-dz-inner');
    new MutationObserver(() => { const x = z.innerText.replace(/\s+/g, ' ').trim(); if (window.__zone[window.__zone.length - 1] !== x) window.__zone.push(x); }).observe(z, { childList: true, characterData: true, subtree: true });
  });
}
const etat = page => page.evaluate(() => {
  const mod = document.getElementById('s33-upload-modal'), t = document.getElementById('toast');
  const choix = Array.from(document.body.children).filter(e => e.tagName === 'DIV' && /PDF volumineux/.test(e.textContent || '') && e.id !== 's33-upload-modal' && e.id !== 's33-folder-view-modal');
  if (!mod) return { fenetre: false, choix: choix.length, toast: t.classList.contains('show') ? t.textContent : '' };
  const btn = document.getElementById('s33-upload-save'), f = window._s33UploadBlob;
  return {
    fenetre: true, choix: choix.length,
    zone: document.getElementById('s33-dz-inner').innerText.replace(/\s+/g, ' ').trim(),
    zoneRouge: !!document.querySelector('#s33-dz-inner [style*="var(--red)"]'),
    nomVisible: document.getElementById('s33-name-row').style.display !== 'none',
    nom: document.getElementById('s33-upload-name').value,
    actif: !btn.disabled, bouton: btn.textContent,
    pret: f ? { nom: f.name, octets: f.size, type: f.type } : null,
    base64: !!window._s33UploadData,
    toast: t.classList.contains('show') ? t.textContent : '',
  };
});
const envois = async (page, n) => {
  await page.waitForFunction(k => window.__envois.length >= k && window.__envois.every(e => e.sha256), n, { timeout: 120000 });
  return page.evaluate(() => window.__envois.map(e => ({ chemin: decodeURIComponent(e.url.replace(/^.*admin-docs\//, '')), type: e.type, taille: e.taille, sha256: e.sha256 })));
};
const enregistrer = async page => {
  await page.click('#s33-upload-save');
  await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 180000 });
  await page.waitForTimeout(250);
};
const propre = (nom, o) => {
  v(nom + ' : aucune erreur JavaScript', o.erreurs.length === 0, o.erreurs);
  v(nom + ' : console sans erreur', !(o.m.consoles || []).filter(c => !/Compression document|s33CompresserPdfSous|Storage upload|Invalid PDF|Warning:/.test(c)).length, o.m.consoles);
};
// Ce qui est tout devant, au centre d'un element (pour savoir si une fenetre est cachee)
const devant = (page, sel) => page.evaluate(s => {
  const el = typeof s === 'string' ? document.querySelector(s) : null;
  if (!el) return { absent: true };
  const r = el.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { vu: !!e && (e === el || el.contains(e)), dessus: e ? (e.id || e.className || e.tagName) : null };
}, sel);

// Un PDF sous la limite : ajoute tel quel, tout de suite, sans fenetre
async function telQuel(nom, o, fichier) {
  const { page, m } = o;
  await versDossier(page, 202, DOSSIER);
  await ajouter(page);
  const t0 = Date.now();
  await page.setInputFiles('#s33-file-input', PDF + '/' + fichier);
  await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 5000 }).catch(() => {});
  const delai = Date.now() - t0;
  let e = await etat(page);
  v(nom + ' : aucune fenêtre « PDF volumineux »', e.choix === 0, e.choix);
  v(nom + ' : « Enregistrer » disponible en moins de 2 s', e.actif && delai < 2000, [e.actif, delai]);
  v(nom + ' : la zone montre le nom et le poids', e.zone.indexOf(fichier) >= 0 && e.zone.indexOf(mb(taille(fichier))) >= 0 && !e.zoneRouge, e.zone);
  v(nom + ' : le nom du document est proposé', e.nomVisible && e.nom === fichier.replace(/\.pdf$/, ''), [e.nomVisible, e.nom]);
  v(nom + ' : le fichier prêt est le fichier choisi, sans base64', e.pret && e.pret.nom === fichier && e.pret.octets === taille(fichier) && e.pret.type === 'application/pdf' && !e.base64, e.pret);
  v(nom + ' : aucune compression (aucune image fabriquée)', (await page.evaluate(() => window.__jpeg.length)) === 0);
  if (nom === 'PDF de 4,3 Mo') await page.screenshot({ path: SORTIE + '/docs-' + (o.tel ? 'telephone' : 'ordinateur') + '-fichier-choisi.png' });
  await enregistrer(page);
  const en = await envois(page, 1);
  v(nom + ' : un seul dépôt au stockage', m.depots.length === 1 && en.length === 1, m.depots);
  v(nom + ' : dépôt octet pour octet identique au fichier choisi', en[0].taille === taille(fichier) && en[0].sha256 === empreinte(fichier) && en[0].type === 'application/pdf', en[0]);
  v(nom + ' : chemin du dépôt dans le dossier du projet', /^proj\/202\/Plans___Coupes___Fa_ades\/\d+_[a-z]+\.pdf$/.test(en[0].chemin), en[0].chemin);
  const d = m.data.media[m.data.media.length - 1];
  v(nom + ' : une ligne « media » complète', m.data.media.length === 1 && d && d.name === fichier.replace(/\.pdf$/, '') && d.folder === DOSSIER && d.is_pdf === true && d.mime === 'application/pdf' && d.file_path === en[0].chemin && d.data === null && d.project_id === 202 && d.is_project_doc === true && d.size === mb(taille(fichier)), d);
  const toasts = await page.evaluate(() => window.__toasts.slice());
  v(nom + ' : message « ajouté ✓ »', toasts[toasts.length - 1] === '« ' + fichier.replace(/\.pdf$/, '') + ' » ajouté ✓', toasts.slice(-2));
  v(nom + ' : le document apparaît dans le dossier', (await page.evaluate(() => Array.from(document.querySelectorAll('#s33-folder-view-modal .s33-doc-name')).map(x => x.textContent))).indexOf(fichier.replace(/\.pdf$/, '')) >= 0);
  notes.push(nom + ' : prêt en ' + delai + ' ms, déposé tel quel (' + mb(taille(fichier)) + ')');
}

const SC = {
  // ── La panne signalee : un PDF de plus de 4 Mo dans un dossier de projet ──
  async quatre(b) {
    const o = await page0(b, ORDI);
    await telQuel('PDF de 4,3 Mo', o, 'quatre.pdf');
    propre('quatre', o);
    await o.ctx.close();
  },
  async quatreTelephone(b) {
    const o = Object.assign(await page0(b, TEL), { tel: true });
    await telQuel('PDF de 4,3 Mo', o, 'quatre.pdf');
    v('téléphone : la page ne déborde pas', await o.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    propre('quatre (téléphone)', o);
    await o.ctx.close();
  },
  async membre(b) {
    const o = await page0(b, ORDI, 'zineb');
    await telQuel('membre, PDF de 4,3 Mo', o, 'quatre.pdf');
    v('membre : le document porte son nom', o.m.data.media[0].added_by === 'Zineb', o.m.data.media[0].added_by);
    propre('membre', o);
    await o.ctx.close();
  },
  // ── Le cas signale : un dossier cree a la main, un nom de fichier avec accents ──
  async nomAccentue(b) {
    const media = [{ id: 950, name: 'Version courte', project_id: 202, is_project_doc: true, folder: 'Plaquette CRI', doc_type: 'doc_admin', added_at: '22/12/2026', added_by: 'Chaima Zerkdi', size: '1.2 MB', data: null, is_pdf: true, mime: 'application/pdf', file_path: 'proj/202/Plaquette_CRI/courte.pdf' }];
    const o = await page0(b, TEL, 'admin', media), { page, m } = o;
    await versDossier(page, 202, 'Plaquette CRI');
    const tampon = fs.readFileSync(PDF + '/quatre.pdf');
    const noms = ['Plaquette complète.pdf', "Titre d'occupation — façade (n°2).pdf"];
    for (const nom of noms) {
      await ajouter(page);
      // En tampon : sans langue reglee sur la machine, Playwright n'ouvre pas un chemin accentue
      // (le fichier n'est pas choisi du tout, et l'app n'y est pour rien).
      await page.setInputFiles('#s33-file-input', { name: nom, mimeType: 'application/pdf', buffer: tampon });
      await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 5000 }).catch(() => {});
      const e = await etat(page);
      v(nom + ' : prêt tout de suite, nom proposé sans l’extension', e.actif && e.choix === 0 && e.nom === nom.replace(/\.pdf$/, '') && e.pret && e.pret.nom === nom && e.pret.octets === tampon.length, e);
      await enregistrer(page);
    }
    const en = await envois(page, 2);
    v('noms accentués : deux dépôts identiques au fichier choisi', en.length === 2 && en.every(x => x.sha256 === empreinte('quatre.pdf') && x.taille === tampon.length), en);
    v('noms accentués : chemins du stockage sans caractère spécial', en.every(x => /^proj\/202\/Plaquette_CRI\/\d+_[A-Za-z0-9_-]+\.pdf$/.test(x.chemin)), en.map(x => x.chemin));
    v('noms accentués : lignes « media » avec le vrai nom, dans le dossier', m.data.media.length === 3 && m.data.media[1].name === 'Plaquette complète' && m.data.media[2].name === "Titre d'occupation — façade (n°2)" && m.data.media.slice(1).every(d => d.folder === 'Plaquette CRI' && d.is_pdf && d.file_path), m.data.media.map(d => d.name + ' / ' + d.folder));
    v('noms accentués : les trois documents sont dans le dossier', (await page.evaluate(() => Array.from(document.querySelectorAll('#s33-folder-view-modal .s33-doc-name')).map(x => x.textContent))).join(' | ') === "Version courte | Plaquette complète | Titre d'occupation — façade (n°2)", await page.evaluate(() => Array.from(document.querySelectorAll('#s33-folder-view-modal .s33-doc-name')).map(x => x.textContent)));
    propre('noms accentués', o);
    await o.ctx.close();
  },
  async trente(b) {
    const o = await page0(b, ORDI);
    await telQuel('PDF de 28 Mo', o, 'trente.pdf');
    propre('trente', o);
    await o.ctx.close();
  },

  // ── Au-dela de la limite du stockage : l'app compresse seule ──
  async lourd(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    await versDossier(page, 202, DOSSIER);
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/plaquette-lourde.pdf');
    await page.waitForFunction(() => /page 5 sur 30/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 60000 });
    let e = await etat(page);
    v('lourd, pendant : la zone montre l’avancement', /^hourglass_top Compression… page \d+ sur 30$/.test(e.zone), e.zone);
    v('lourd, pendant : « Enregistrer » attend, rien n’est prêt', !e.actif && !e.pret && e.choix === 0, e);
    await page.screenshot({ path: SORTIE + '/docs-ordinateur-compression.png' });
    // Enregistrer pendant la compression : rien ne part
    await page.evaluate(() => s33SaveUpload());
    await page.waitForTimeout(200);
    v('lourd, pendant : enregistrer n’envoie rien', m.depots.length === 0 && /Sélectionnez un fichier/.test((await etat(page)).toast), [m.depots, (await etat(page)).toast]);
    const t0 = Date.now();
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 300000, polling: 250 });
    e = await etat(page);
    const o0 = taille('plaquette-lourde.pdf');
    v('lourd : la copie tient sous 49 Mo', e.pret && e.pret.octets <= LIMITE && e.pret.octets < o0, e.pret);
    v('lourd : nom « … (compressé).pdf »', e.pret && e.pret.nom === 'plaquette-lourde (compressé).pdf' && e.pret.type === 'application/pdf' && e.nom === 'plaquette-lourde (compressé)', [e.pret, e.nom]);
    v('lourd : la zone montre « avant → après (compressé) »', e.pret && e.zone.indexOf(mb(o0) + ' → ' + mb(e.pret.octets) + ' (compressé)') >= 0, e.zone);
    const zone = await page.evaluate(() => window.__zone.slice());
    const pages = zone.filter(z => /Compression… page \d+ sur 30$/.test(z));
    v('lourd : avancement page par page, puis assemblage', pages.length === 30 && zone.some(z => /Assemblage du PDF…$/.test(z)), [pages.length, zone.slice(-4)]);
    const lu = await page.evaluate(async () => {
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await window._s33UploadBlob.arrayBuffer()) }).promise;
      const f = [];
      for (let i = 1; i <= pdf.numPages; i++) { const vp = (await pdf.getPage(i)).getViewport({ scale: 1 }); f.push([Math.round(vp.width * 10) / 10, Math.round(vp.height * 10) / 10]); }
      const n = pdf.numPages; await pdf.destroy(); return { n: n, f: f };
    });
    v('lourd : 30 pages, toutes en A3 couché', lu.n === 30 && lu.f.every(x => Math.abs(x[0] - 1190.6) <= 0.5 && Math.abs(x[1] - 841.9) <= 0.5), [lu.n, lu.f[0]]);
    const toasts = await page.evaluate(() => window.__toasts.slice());
    v('lourd : message « PDF compressé »', toasts.some(t => /^PDF compressé : 71\.6 MB → \d+\.\d MB$/.test(t)), toasts.slice(-3));
    await page.screenshot({ path: SORTIE + '/docs-ordinateur-compresse.png' });
    await enregistrer(page);
    const en = await envois(page, 1);
    v('lourd : la copie déposée est celle annoncée', en.length === 1 && en[0].taille === e.pret.octets && en[0].taille <= LIMITE && en[0].type === 'application/pdf', en);
    const d = m.data.media[0];
    v('lourd : ligne « media » avec le poids de la copie', d && d.name === 'plaquette-lourde (compressé)' && d.size === mb(e.pret.octets) && d.is_pdf === true && d.file_path === en[0].chemin, d);
    notes.push('PDF de 71,6 Mo : ' + mb(e.pret.octets) + ' en ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s après la page 5');
    propre('lourd', o);
    await o.ctx.close();
  },

  // ── Changer d'avis pendant la compression ──
  async annuler(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    const silence = async () => {       // plus aucune image fabriquee pendant 2 s, atteint en moins de 6 s
      const t0 = Date.now(); let n0 = await page.evaluate(() => window.__jpeg.length), stable = Date.now();
      while (Date.now() - t0 < 8000) {
        await page.waitForTimeout(250);
        const n1 = await page.evaluate(() => window.__jpeg.length);
        if (n1 !== n0) { n0 = n1; stable = Date.now(); } else if (Date.now() - stable >= 2000) break;
      }
      return Date.now() - stable >= 2000 && stable - t0 < 6000;
    };
    await versDossier(page, 202, DOSSIER);
    // 1) Un autre fichier choisi pendant la compression : c'est lui qui compte
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/plaquette-lourde.pdf');
    await page.waitForFunction(() => /page 3 sur 30/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 60000 });
    await page.setInputFiles('#s33-file-input', PDF + '/leger.pdf');
    await page.waitForTimeout(600);
    let e = await etat(page);
    v('autre fichier : c’est lui qui est prêt', e.pret && e.pret.nom === 'leger.pdf' && e.actif && e.nom === 'leger', e);
    v('autre fichier : l’ancienne compression s’arrête', await silence());
    e = await etat(page);
    v('autre fichier : la zone ne revient pas en arrière', e.zone.indexOf('leger.pdf') >= 0 && e.pret && e.pret.nom === 'leger.pdf', e.zone);
    await enregistrer(page);
    const en = await envois(page, 1);
    v('autre fichier : c’est lui qui est déposé', en.length === 1 && en[0].sha256 === empreinte('leger.pdf'), en);
    // 2) Fenetre fermee pendant la compression
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/plaquette-lourde.pdf');
    await page.waitForFunction(() => /page 3 sur 30/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 60000 });
    await page.click('#s33-upload-modal button:has-text("Annuler")');
    v('fenêtre fermée : la compression s’arrête', await silence());
    v('fenêtre fermée : rien de plus n’est déposé, aucun message d’échec', m.depots.length === 1 && m.data.media.length === 1 && !(await page.evaluate(() => window.__toasts.some(t => /impossible/.test(t)))), [m.depots.length, await page.evaluate(() => window.__toasts)]);
    // 3) Une image choisie pendant la compression
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/plaquette-lourde.pdf');
    await page.waitForFunction(() => /page 2 sur 30/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 60000 });
    await page.setInputFiles('#s33-file-input', { name: 'croquis.png', mimeType: 'image/png', buffer: IMAGE });
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 10000 }).catch(() => {});
    e = await etat(page);
    v('image pendant la compression : c’est l’image qui est prête', e.actif && e.base64 && !e.pret && e.zone.indexOf('croquis.png') >= 0, e);
    v('image pendant la compression : la compression s’arrête', await silence());
    v('image pendant la compression : la zone garde l’image', (await etat(page)).zone.indexOf('croquis.png') >= 0, (await etat(page)).zone);
    propre('annuler', o);
    await o.ctx.close();
  },

  // ── Ce qui ne peut pas etre compresse : on le dit, rien n'est retenu ──
  async refus(b) {
    const o = await page0(b, TEL), { page, m } = o;
    await versDossier(page, 202, DOSSIER);
    await ajouter(page);
    for (const [f, raison] of [['illisible.pdf', 'Ce fichier n’est pas un PDF lisible.'], ['long.pdf', 'Ce PDF fait 301 pages. Au-delà de 300, la compression dans l’app n’est pas possible.'], ['protege.pdf', 'Ce PDF est protégé par un mot de passe.']]) {
      await page.setInputFiles('#s33-file-input', PDF + '/' + f);
      await page.waitForFunction(() => /Non ajouté/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 120000 });
      const e = await etat(page);
      const attendu = raison.replace(/’/g, "'");
      v(f + ' : la zone explique, en rouge', e.zoneRouge && e.zone.indexOf('Non ajouté (' + mb(taille(f)) + ')') >= 0 && e.zone.indexOf(attendu) >= 0 && /Cliquez pour choisir un autre fichier$/.test(e.zone), e.zone);
      v(f + ' : rien n’est prêt, « Enregistrer » inactif, pas de nom demandé', !e.pret && !e.base64 && !e.actif && !e.nomVisible, e);
      v(f + ' : message du bas', e.toast === '« ' + f + ' » : compression impossible, le fichier n\'est pas ajouté. ' + attendu, e.toast);
      if (f === 'illisible.pdf') await page.screenshot({ path: SORTIE + '/docs-telephone-refus.png' });
    }
    v('refus : rien n’est parti', m.depots.length === 0 && m.data.media.length === 0);
    // Apres un refus, on choisit un autre fichier dans la meme fenetre
    await page.setInputFiles('#s33-file-input', PDF + '/leger.pdf');
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 5000 }).catch(() => {});
    const e = await etat(page);
    v('après un refus : un autre PDF se choisit normalement', e.actif && e.pret && e.pret.nom === 'leger.pdf' && !e.zoneRouge && e.nomVisible, e);
    await enregistrer(page);
    v('après un refus : il est ajouté', m.data.media.length === 1 && m.data.media[0].name === 'leger', m.data.media);
    // Un format refuse
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', { name: 'plan.dwg', mimeType: 'application/acad', buffer: Buffer.from('x') });
    await page.waitForTimeout(200);
    v('format refusé : message visible', (await etat(page)).toast === 'Format non accepté', (await etat(page)).toast);
    propre('refus', o);
    await o.ctx.close();
  },

  // ── Plusieurs fichiers d'un coup ──
  async groupe(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    await versDossier(page, 202, DOSSIER);
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', [PDF + '/croquis.png', PDF + '/quatre.pdf', PDF + '/plaquette-lourde.pdf']);
    await page.waitForFunction(() => /compression, page 4 sur 30/.test(document.getElementById('s33-dz-inner').innerText), null, { timeout: 120000 });
    v('groupe : aucune fenêtre « PDF volumineux »', (await etat(page)).choix === 0);
    await page.screenshot({ path: SORTIE + '/docs-ordinateur-groupe.png' });
    await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 300000, polling: 250 });
    const en = await envois(page, 3);
    v('groupe : trois dépôts, trois lignes', m.depots.length === 3 && m.data.media.length === 3, [m.depots, m.data.media.length]);
    const q = en.find(x => /quatre\.pdf$/.test(x.chemin)), l = en.find(x => /plaquette-lourde/.test(x.chemin)), i = en.find(x => /croquis/.test(x.chemin));
    v('groupe : le PDF de 4,3 Mo est déposé tel quel', q && q.sha256 === empreinte('quatre.pdf') && q.type === 'application/pdf', q);
    v('groupe : le PDF de 71,6 Mo est compressé sous 49 Mo', l && l.taille <= LIMITE && l.taille < taille('plaquette-lourde.pdf') && l.type === 'application/pdf', l);
    v('groupe : l’image part en image', i && /^image\//.test(i.type), i);
    const noms = m.data.media.map(d => d.name + ' | ' + d.mime + ' | ' + d.size);
    v('groupe : noms et poids des lignes', m.data.media.some(d => d.name === 'quatre' && d.size === mb(taille('quatre.pdf')) && d.is_pdf) && m.data.media.some(d => d.name === 'plaquette-lourde (compressé)' && d.is_pdf && d.size === mb(l.taille)) && m.data.media.some(d => d.name === 'croquis' && !d.is_pdf && !!d.thumb), noms);
    let toasts = await page.evaluate(() => window.__toasts.slice());
    v('groupe : message final « 3 fichier(s) ajouté(s) »', toasts[toasts.length - 1] === '3 fichier(s) ajouté(s)', toasts.slice(-2));
    // Un PDF impossible dans le lot : il est nomme, les autres passent
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', [PDF + '/illisible.pdf', PDF + '/leger.pdf']);
    await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 120000, polling: 250 });
    await page.waitForTimeout(250);
    toasts = await page.evaluate(() => window.__toasts.slice());
    v('groupe, PDF impossible : il est nommé, l’autre est ajouté', toasts[toasts.length - 1] === '1 fichier(s) ajouté(s) • trop lourd (plus de 49 Mo) : illisible.pdf' && m.data.media.length === 4 && m.data.media[3].name === 'leger', [toasts.slice(-2), m.data.media.length]);
    propre('groupe', o);
    await o.ctx.close();
  },

  // ── Photo et video : comme avant ──
  async autres(b) {
    const o = await page0(b, TEL), { page, m } = o;
    await versDossier(page, 202, DOSSIER);
    // Une photo seule
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', { name: 'croquis.png', mimeType: 'image/png', buffer: IMAGE });
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 10000 }).catch(() => {});
    let e = await etat(page);
    v('photo : prête, par le chemin des images', e.actif && e.base64 && !e.pret && e.zone.indexOf('croquis.png') >= 0 && e.nom === 'croquis', e);
    await enregistrer(page);
    let en = await envois(page, 1);
    v('photo : déposée en image, ligne avec vignette', en.length === 1 && /^image\//.test(en[0].type) && m.data.media.length === 1 && !m.data.media[0].is_pdf && !!m.data.media[0].thumb && m.data.media[0].data === null, [en, m.data.media[0] && Object.keys(m.data.media[0])]);
    // Une petite video
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', { name: 'visite.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(300000, 1) });
    await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 30000, polling: 250 });
    en = await envois(page, 2);
    v('vidéo : déposée directement', en.length === 2 && en[1].type === 'video/mp4' && en[1].taille === 300000 && m.data.media.length === 2 && m.data.media[1].mime === 'video/mp4', [en[1], m.data.media.length]);
    // Une video au-dessus de la limite du stockage : le vrai motif
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', { name: 'longue.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(LIMITE + 1000, 1) });
    await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 30000, polling: 250 });
    await page.waitForTimeout(250);
    const toasts = await page.evaluate(() => window.__toasts.slice());
    v('vidéo de plus de 49 Mo : dit la vraie limite, rien n’est envoyé', toasts[toasts.length - 1] === '0 fichier(s) ajouté(s) • trop lourd (plus de 49 Mo) : longue.mp4' && m.depots.length === 2, [toasts.slice(-3), m.depots.length]);
    // Suivie d'un autre fichier : le conseil s'affiche pendant que la suite part
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', [{ name: 'longue.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(LIMITE + 1000, 1) }, { name: 'courte.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(200000, 1) }]);
    await page.waitForFunction(() => !document.getElementById('s33-upload-modal'), null, { timeout: 30000, polling: 250 });
    await page.waitForTimeout(250);
    const t2 = await page.evaluate(() => window.__toasts.slice());
    v('vidéo trop lourde suivie d’une autre : conseil affiché, l’autre est ajoutée', t2.indexOf('« longue.mp4 » dépasse 49 Mo — filmez plus court ou réduisez la qualité') >= 0 && t2[t2.length - 1] === '1 fichier(s) ajouté(s) • trop lourd (plus de 49 Mo) : longue.mp4' && m.data.media.length === 3, [t2.slice(-3), m.data.media.length]);
    propre('autres', o);
    await o.ctx.close();
  },

  // ── Le stockage refuse : on le dit, la fenetre reste, le second essai passe ──
  async stockage(b) {
    const o = await page0(b, TEL), { page, m } = o;
    await versDossier(page, 202, DOSSIER);
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/quatre.pdf');
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 5000 });
    m.echec.depot = true;
    await page.click('#s33-upload-save');
    await page.waitForFunction(() => document.getElementById('s33-upload-save').textContent === 'Enregistrer' && !document.getElementById('s33-upload-save').disabled && window.__envois.length >= 1, null, { timeout: 60000 });
    let e = await etat(page);
    v('stockage refusé : message, pas de « ajouté »', e.toast === '« quatre » non envoyé — vérifiez la connexion et réessayez' && !(await page.evaluate(() => window.__toasts.some(t => /ajouté/.test(t)))), e.toast);
    v('stockage refusé : la fenêtre reste, le fichier reste prêt', e.fenetre && e.actif && e.pret && e.pret.nom === 'quatre.pdf' && m.data.media.length === 0, e);
    v('stockage refusé : le message se lit par-dessus la fenêtre', (await devant(page, '#toast')).vu, await devant(page, '#toast'));
    await page.screenshot({ path: SORTIE + '/docs-telephone-stockage-refuse.png' });
    delete m.echec.depot;
    await page.waitForTimeout(5200);     // un « ajouté » dans les 4 s qui suivent un échec d'écriture est tu par l'app
    await enregistrer(page);
    const en = await envois(page, 2);
    v('second essai : déposé tel quel, une seule ligne', en[1].sha256 === empreinte('quatre.pdf') && m.data.media.length === 1 && m.data.media[0].file_path === en[1].chemin, [en[1], m.data.media.length]);
    // La base refuse la ligne : le fichier depose est retire, on le dit
    await ajouter(page);
    await page.setInputFiles('#s33-file-input', PDF + '/leger.pdf');
    await page.waitForFunction(() => !document.getElementById('s33-upload-save').disabled, null, { timeout: 5000 });
    m.echec['POST media'] = 500;
    await page.click('#s33-upload-save');
    await page.waitForFunction(() => document.getElementById('s33-upload-save') && document.getElementById('s33-upload-save').textContent === 'Enregistrer' && !document.getElementById('s33-upload-save').disabled && window.__envois.length >= 3, null, { timeout: 60000 });
    await page.waitForTimeout(300);
    e = await etat(page);
    v('base qui refuse : message, fenêtre ouverte, dépôt retiré', e.fenetre && /non envoyé/.test(e.toast) && m.data.media.length === 1 && (m.retires || []).length === 1, [e.toast, m.data.media.length, m.retires]);
    propre('stockage', o);
    await o.ctx.close();
  },

  // ── Aucune fenetre ne s'ouvre derriere une autre dans un dossier de projet ──
  async fenetres(b) {
    const now = new Date().toLocaleDateString('fr-MA');
    const doc = (id, name, extra) => Object.assign({ id, name, project_id: 202, is_project_doc: true, folder: DOSSIER, doc_type: 'plan_cadastral', added_at: now, added_by: 'Zineb', size: '1.0 MB', data: null }, extra);
    const media = [doc(901, 'Plan RDC', { is_pdf: true, mime: 'application/pdf', file_path: 'proj/202/Plans/rdc.pdf' }), doc(902, 'Façade nord', { is_pdf: false, mime: 'image/jpeg', file_path: 'proj/202/Plans/facade.jpg' })];
    for (const [nomVp, vp] of [['ordinateur', ORDI], ['téléphone', TEL]]) {
      const o = await page0(b, vp, 'admin', media.map(x => Object.assign({}, x))), { page } = o;
      await versDossier(page, 202, DOSSIER);
      // Tout ce qui est en plein ecran au niveau de la page : la derniere fenetre ouverte doit etre devant
      const audit = () => page.evaluate(() => {
        const W = window.innerWidth, H = window.innerHeight;
        const pleins = Array.from(document.body.children).filter(e => {
          if (e.tagName !== 'DIV') return false;
          const s = getComputedStyle(e), r = e.getBoundingClientRect();
          return s.position === 'fixed' && s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity) > 0.05 && s.pointerEvents !== 'none' && r.width >= W * 0.9 && r.height >= H * 0.9;
        });
        const dernier = pleins[pleins.length - 1];
        if (!dernier) return { n: 0 };
        // au centre de sa carte (son premier enfant), que voit-on ?
        const carte = dernier.firstElementChild || dernier, r = carte.getBoundingClientRect();
        const e = document.elementFromPoint(Math.min(W - 2, Math.max(1, r.left + r.width / 2)), Math.min(H - 2, Math.max(1, r.top + Math.min(r.height, H) / 2)));
        return { n: pleins.length, derniere: dernier.id || dernier.className || '(sans nom)', z: pleins.map(x => (x.id || x.className || '?') + ':' + getComputedStyle(x).zIndex), devant: !!e && dernier.contains(e) };
      });
      let a = await audit();
      v(nomVp + ' : le dossier est devant', a.n >= 1 && a.devant && a.derniere === 's33-folder-view-modal', a);
      // Deplacer un document
      await page.click('#s33-folder-view-modal .s33-doc-btn[title="Déplacer"]');
      await page.waitForTimeout(300);
      a = await audit();
      v(nomVp + ' : « Déplacer » s’ouvre devant le dossier', a.n >= 2 && a.devant && a.derniere !== 's33-folder-view-modal', a);
      await page.screenshot({ path: SORTIE + '/fenetres-' + nomVp + '-deplacer.png' });
      await page.evaluate(() => { const m = Array.from(document.querySelectorAll('.s33-modal-backdrop')).pop(); if (m && m.id !== 's33-folder-view-modal') m.remove(); });
      // Ajouter un fichier, puis un message
      await ajouter(page);
      a = await audit();
      v(nomVp + ' : « Ajouter un fichier » s’ouvre devant le dossier', a.devant && a.derniere === 's33-upload-modal', a);
      await page.evaluate(() => toast('Message d’essai — non envoyé'));
      await page.waitForTimeout(400);
      const t = await devant(page, '#toast');
      v(nomVp + ' : le message du bas est devant les deux fenêtres', t.vu, t);
      await page.screenshot({ path: SORTIE + '/fenetres-' + nomVp + '-message.png' });
      await page.click('#s33-upload-modal button:has-text("Annuler")');
      // Voir un PDF, puis une image
      const avant = await page.evaluate(() => document.body.children.length);
      await page.click('#s33-folder-view-modal .s33-doc-card:has(.s33-doc-name:text-is("Façade nord")) .s33-doc-btn[title="Voir"]');
      await page.waitForTimeout(1200);
      await page.waitForFunction(() => { const i = document.querySelector('#lightbox.open img'); return i && i.complete && i.naturalWidth > 1; }, null, { timeout: 10000 }).catch(() => {});
      const im = await devant(page, '#lightbox.open img');
      v(nomVp + ' : l’image ouverte par « Voir » est devant le dossier', im.vu === true, im);
      const fe = await devant(page, '#lightbox-close');
      v(nomVp + ' : son bouton « fermer » aussi', fe.vu === true, fe);
      await page.screenshot({ path: SORTIE + '/fenetres-' + nomVp + '-voir.png' });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.evaluate(n => { Array.from(document.body.children).slice(n).forEach(e => { if (e.tagName === 'DIV' && getComputedStyle(e).position === 'fixed' && e.id !== 'toast') e.remove(); }); }, avant);
      // Nouveau dossier, et menu d'un dossier (depuis la fiche, dossier ferme)
      await page.evaluate(() => { if (document.getElementById('s33-folder-view-modal')) s33CloseFolder(); });
      await page.click('.s33-folder-tile.new');
      await page.waitForTimeout(300);
      a = await audit();
      v(nomVp + ' : « Nouveau dossier » est devant', a.n >= 1 && a.devant, a);
      await page.evaluate(() => { const m = document.getElementById('s33-folder-modal'); if (m) m.remove(); });
      await page.click('.s33-folder-tile .s33-folder-menu');
      await page.waitForTimeout(300);
      a = await audit();
      v(nomVp + ' : le menu d’un dossier est devant', a.n >= 1 && a.devant, a);
      propre('fenêtres (' + nomVp + ')', o);
      await o.ctx.close();
    }
  },
};

(async () => {
  const voulus = process.argv.slice(2);
  const b = await navigateur();
  for (const nom of (voulus.length ? voulus : Object.keys(SC))) {
    const t0 = Date.now(), avant = bilanCompte();
    try { await SC[nom](b); }
    catch (e) { v(nom + ' : le scénario va au bout', false, String(e && e.stack || e).slice(0, 700)); }
    console.log('· ' + nom + ' : ' + (bilanCompte() - avant) + ' vérifications, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  await b.close();
  notes.forEach(n => console.log('  ' + n));
  process.exit(bilan() ? 1 : 0);
})();
