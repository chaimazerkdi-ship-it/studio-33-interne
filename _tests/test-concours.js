// Concours (18/12/2026) : un PDF de plus de 49 Mo est compresse par l'app au
// moment ou on le joint ; un envoi rate n'est plus annonce « Ajoute ».
// Serveur simule (lib.js), gros PDF d'essai (node _tests/faire-pdf.js d'abord).
// Usage : node _tests/test-concours.js [scenario ...]
const fs = require('fs');
const { monde, ouvrir, navigateur, PDFS: PDF, SORTIE } = require('./lib.js');
const LIMITE = 49 * 1024 * 1024;
const ORDI = { width: 1280, height: 800 }, TEL = { width: 390, height: 844 };

const R = { ok: 0, ko: 0, lignes: [] };
const v = (nom, cond, detail) => { if (cond) R.ok++; else { R.ko++; R.lignes.push('ECHEC  ' + nom + (detail !== undefined ? '  → ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); } };
const mo = o => (o / 1048576).toFixed(1) + ' Mo';
const notes = [];

async function page0(b, vp, concours) {
  const m = monde('admin');
  m.data.concours = concours || [];
  const o = await ouvrir(b, m, { vp });
  const page = o.page;
  // Journal : chaque image JPEG fabriquee, chaque changement du libelle et du bouton
  await page.evaluate(() => {
    window.__jpeg = []; window.__labels = []; window.__boutons = []; window.__toasts = [];
    const tb = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function(cb, type, q) {
      const c = this, w = c.width, h = c.height;
      return tb.call(c, function(bl) { window.__jpeg.push({ w: w, h: h, q: q, o: bl ? bl.size : 0 }); cb(bl); }, type, q);
    };
    const suivre = (sel, liste, marquer) => {
      document.querySelectorAll(sel).forEach(el => new MutationObserver(() => {
        const t = el.textContent;
        if (liste[liste.length - 1] !== t) liste.push(t);
      }).observe(el, { childList: true, characterData: true, subtree: true }));
    };
    suivre('[id^="co-file-"][id$="-name"]', window.__labels, true);
    window.__retours = [];
    const f0 = window.s33CompresserPdfSous;
    window.s33CompresserPdfSous = async function(file, max, prog) {
      window.__jpeg.push({ debut: file.name });
      const r = await f0.call(this, file, max, function(i, n, etape) { window.__jpeg.push(etape === 1 ? { page: i, sur: n } : { etape: etape }); return prog ? prog(i, n, etape) : undefined; });
      window.__retours.push({ nom: file.name, max: max, octets: r.octets, pages: r.pages, detail: r.detail });
      window.__dernier = r.blob;
      return r;
    };
    suivre('#co-save-btn', window.__boutons, false);
    suivre('#toast', window.__toasts, false);
  });
  await page.evaluate(() => navigate('concours'));
  await page.waitForTimeout(300);
  return Object.assign(o, { m });
}
const ouvrirFenetre = async (page, id) => { await page.evaluate(i => openConcoursModal(i || undefined), id || null); await page.waitForTimeout(150); };
const cocher = (page, doc) => page.evaluate(d => { const c = document.getElementById('co-doc-' + d); if (!c.checked) c.click(); }, doc);
const decocher = (page, doc) => page.evaluate(d => { const c = document.getElementById('co-doc-' + d); if (c.checked) c.click(); }, doc);
async function joindre(page, doc, fichier) {
  await cocher(page, doc);
  await page.setInputFiles('#co-file-' + doc, PDF + '/' + fichier);
}
const etat = (page, doc) => page.evaluate(d => {
  const f = _coPendingFiles[d], btn = document.getElementById('co-save-btn'), t = document.getElementById('toast');
  return {
    label: document.getElementById('co-file-' + d + '-name').textContent,
    attente: f ? { nom: f.name, octets: f.size, type: f.type } : null,
    bouton: { coupe: btn.disabled, texte: btn.textContent, envoi: btn.dataset.envoi || '' },
    toast: t.classList.contains('show') ? t.textContent : '',
    champ: document.getElementById('co-file-' + d).value,
    enCours: coCompressionEnCours(),
    ouverte: document.getElementById('concours-modal').classList.contains('open'),
    editId: document.getElementById('co-edit-id').value,
    fp: document.getElementById('co-fp-' + d).value,
  };
}, doc);
async function finCompression(page, ms) {
  const t0 = Date.now();
  await page.waitForFunction(() => coCompressionEnCours(), null, { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => !coCompressionEnCours(), null, { timeout: ms || 480000, polling: 250 });
  return (Date.now() - t0) / 1000;
}
// Ce que la compression a fait pour un fichier, d'apres le journal des images
// fabriquees, puis un modele independant de ce qu'elle devait choisir :
//  etape 1 : pour chaque page, le mieux classe des essais qui tient dans sa
//            part (ce qui reste / pages qui restent) ; sinon le plancher ;
//  etape 2 : la place restante remonte la page la plus compressee d'abord.
// Le resultat du modele est compare a ce que l'app a rendu (detail).
const bilanJpeg = (page, nomFichier, limite) => page.evaluate(([nomFichier, LIMITE]) => {
  const Q = [0.85, 0.75, 0.65, 0.55];
  const debut = window.__jpeg.map(e => e.debut).lastIndexOf(nomFichier);
  const pages = []; let cur = null, phase = 1, reprises = 0;
  window.__jpeg.slice(debut + 1).forEach(e => {
    if (e.debut) phase = 9;
    else if (e.etape) phase = e.etape;
    else if (e.page) { if (phase === 1 && (!cur || cur.page !== e.page)) { cur = { page: e.page, essais: [], larg: [] }; pages.push(cur); } }
    else if (phase === 1 && cur) { if (cur.larg.indexOf(e.w) < 0) cur.larg.push(e.w); cur.essais.push({ palier: cur.larg.indexOf(e.w), q: e.q, o: e.o, w: e.w }); }
    else if (phase === 2) reprises++;
  });
  const rang = m => m.palier * 10 + (Q.indexOf(m.q) < 0 ? 9 : Q.indexOf(m.q));
  const cible = Math.floor(LIMITE * 0.96);
  let ecrit = 0;
  const n = pages.length, choix1 = [];
  pages.forEach((p, k) => {
    p.nb = p.essais.length;
    p.essais.sort((x, y) => rang(x) - rang(y));
    const budget = Math.max(20000, (cible - ecrit) / (n - k));
    let c = p.essais.findIndex(e => e.o <= budget);
    if (c < 0) c = p.essais.length - 1;                    // le plancher
    choix1.push(c); ecrit += p.essais[c].o;
  });
  const passe1 = ecrit;
  const choix = choix1.slice(), fige = pages.map(() => false);
  let reste = cible - passe1;
  for (;;) {
    let pire = -1;
    for (let k = 0; k < n; k++) { if (fige[k] || choix[k] === 0) continue; if (pire < 0 || rang(pages[k].essais[choix[k]]) > rang(pages[pire].essais[choix[pire]])) pire = k; }
    if (pire < 0) break;
    const e = pages[pire].essais, cout = e[choix[pire] - 1].o - e[choix[pire]].o;
    if (cout <= reste) { choix[pire]--; reste -= cout; } else fige[pire] = true;
  }
  const attendu = pages.map((p, k) => ({ palier: p.essais[choix[k]].palier, q: p.essais[choix[k]].q, o: p.essais[choix[k]].o }));
  const ret = window.__retours.filter(r => r.nom === nomFichier).pop();
  const rendu = ret ? ret.detail : [];
  const compter = l => { const o = {}; l.forEach(d => { const c = 'palier ' + d.palier + ' q ' + d.q; o[c] = (o[c] || 0) + 1; }); return o; };
  return {
    pages: n, essais: pages.reduce((s, p) => s + p.nb, 0), maxEssais: Math.max(0, ...pages.map(p => p.nb)),
    passe1: passe1, apresPasse1: compter(pages.map((p, k) => p.essais[choix1[k]])),
    attendus: choix.reduce((s, c, k) => s + (c !== choix1[k] ? 1 : 0), 0), reprises: reprises,
    somme: rendu.reduce((s, d) => s + d.o, 0), final: compter(rendu), cible: cible, modele: compter(attendu),
    conforme: rendu.length === attendu.length && rendu.every((d, k) => d.palier === attendu[k].palier && d.q === attendu[k].q && d.o === attendu[k].o),
    ecartsModele: rendu.map((d, k) => (attendu[k] && (d.palier !== attendu[k].palier || d.q !== attendu[k].q || d.o !== attendu[k].o)) ? [k + 1, d, attendu[k]] : null).filter(Boolean).slice(0, 4),
    largeur0: n ? pages[0].larg[0] : 0, largeurs: n ? pages[0].larg : [], paliers: Math.max(0, ...pages.map(p => p.larg.length)),
    pirePassé1: Math.max(0, ...pages.map((p, k) => rang(p.essais[choix1[k]]))), pireFinal: Math.max(0, ...rendu.map(rang)),
  };
}, [nomFichier, limite || LIMITE]);
const resume = bj => bj.essais + ' images essayées (max ' + bj.maxEssais + ' par page), ' + bj.reprises + ' page(s) reprise(s) ; après l’étape 1 : ' + (bj.passe1 / 1048576).toFixed(1) + ' Mo ' + JSON.stringify(bj.apresPasse1) + ' ; à la fin : ' + JSON.stringify(bj.final);
// Verifications communes sur la qualite retenue
function verifierQualite(nom, bj, octets) {
  v(nom + ' : la qualité rendue est celle du modèle (place restante → page la plus compressée d’abord)', bj.conforme, bj.ecartsModele);
  v(nom + ' : autant de reprises que prévu', bj.reprises === bj.attendus, [bj.reprises, bj.attendus]);
  v(nom + ' : la somme des pages tient dans la cible', bj.somme <= bj.cible && Math.abs(octets - bj.somme) < 4000 + bj.pages * 1200, [bj.somme, bj.cible, octets]);
  v(nom + ' : la page la plus compressée ne l’est pas plus qu’après l’étape 1', bj.pireFinal <= bj.pirePassé1, [bj.pirePassé1, bj.pireFinal]);
}
// Relire un PDF avec pdf.js : pages, formats, et un apercu de chaque page demandee
async function relire(page, source, pagesVues) {
  return page.evaluate(async ([source, pagesVues]) => {
    const f = source.dernier ? window.__dernier : source.id ? document.getElementById(source.id).files[0] : source.attente ? _coPendingFiles[source.attente] : document.getElementById('co-file-' + source.champ).files[0];
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    const out = { pages: pdf.numPages, formats: [], apercus: {} };
    for (let i = 1; i <= pdf.numPages; i++) {
      const p = await pdf.getPage(i), vp1 = p.getViewport({ scale: 1 });
      out.formats.push([Math.round(vp1.width * 10) / 10, Math.round(vp1.height * 10) / 10]);
      if (pagesVues.indexOf(i) >= 0) {
        const vp = p.getViewport({ scale: 240 / vp1.width });
        const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
        await p.render({ canvasContext: cx, viewport: vp }).promise;
        const d = cx.getImageData(0, 0, c.width, c.height).data, g = [];
        for (let k = 0; k < d.length; k += 4) g.push(Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]));
        out.apercus[i] = { w: c.width, h: c.height, g: g };
      }
      p.cleanup();
    }
    await pdf.destroy();
    return out;
  }, [source, pagesVues]);
}
// Ecart moyen entre deux apercus, par blocs de 6 x 6 points : le grain (qui
// change forcement d'un rendu a l'autre) s'annule, la structure reste.
const blocs = a => { const B = 6, nx = Math.floor(a.w / B), ny = Math.floor(a.h / B), out = []; for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let s = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) s += a.g[(y * B + j) * a.w + x * B + i]; out.push(s / (B * B)); } return out; };
const ecart = (a, b) => { if (!a || !b || a.g.length !== b.g.length) return 999; const x = blocs(a), y = blocs(b); let s = 0; for (let k = 0; k < x.length; k++) s += Math.abs(x[k] - y[k]); return s / x.length; };
const moyenne = a => a.g.reduce((s, x) => s + x, 0) / a.g.length;
const contraste = a => { const m = moyenne(a); return Math.sqrt(a.g.reduce((s, x) => s + (x - m) * (x - m), 0) / a.g.length); };
// Un morceau de page a 100 % (pour comparer a l'oeil l'original et la copie)
async function morceau(page, source, num, fichier, zone) {
  const b64 = await page.evaluate(async ([source, num, zone]) => {
    const f = source.dernier ? window.__dernier : source.id ? document.getElementById(source.id).files[0] : source.attente ? _coPendingFiles[source.attente] : document.getElementById('co-file-' + source.champ).files[0];
    const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    const p = await pdf.getPage(num), vp = p.getViewport({ scale: 2.2 });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    await p.render({ canvasContext: cx, viewport: vp }).promise;
    const o = document.createElement('canvas'); o.width = zone[2]; o.height = zone[3];
    o.getContext('2d').drawImage(c, Math.round(c.width * zone[0]), Math.round(c.height * zone[1]), zone[2], zone[3], 0, 0, zone[2], zone[3]);
    await pdf.destroy();
    return o.toDataURL('image/png').split(',')[1];
  }, [source, num, zone]);
  fs.writeFileSync(SORTIE + '/' + fichier, Buffer.from(b64, 'base64'));
}
const concoursEcrits = m => m.req.filter(r => r.table === 'concours' && r.meth !== 'GET');
const propre = (nom, o) => { v(nom + ' : aucune erreur JavaScript', o.erreurs.length === 0, o.erreurs); v(nom + ' : console sans erreur', !(o.m.consoles || []).filter(c => !/Compression concours|s33CompresserPdfSous|Upload concours doc failed|Invalid PDF|Warning:/.test(c)).length, o.m.consoles); };

// Verifications communes d'une compression reussie
async function verifierCompression(nom, page, doc, fichier, attendu) {
  const e = await etat(page, doc);
  const origine = fs.statSync(PDF + '/' + fichier).size;
  v(nom + ' : un fichier est en attente', !!e.attente, e);
  if (!e.attente) return null;
  v(nom + ' : la copie tient sous 49 Mo', e.attente.octets <= LIMITE, mo(e.attente.octets));
  v(nom + ' : la copie est plus légère que l’original', e.attente.octets < origine, [mo(origine), mo(e.attente.octets)]);
  v(nom + ' : nom « …-compresse.pdf »', e.attente.nom === fichier.replace(/\.pdf$/, '') + '-compresse.pdf' && e.attente.type === 'application/pdf', e.attente);
  const moFr = o => (o / 1048576).toFixed(1).replace('.', ',') + ' Mo';
  v(nom + ' : libellé « original → copie (compressé) »', e.label === fichier + ' — ' + moFr(origine) + ' → ' + moFr(e.attente.octets) + ' (compressé)', e.label);
  v(nom + ' : « Enregistrer » redevient disponible', !e.bouton.coupe && e.bouton.texte === 'Enregistrer', e.bouton);
  const labels = await page.evaluate(() => window.__labels.slice());
  const pages = labels.filter(l => /^Compression… page \d+ sur \d+$/.test(l));
  v(nom + ' : avancement « Compression… page i sur n » pour chaque page', pages.length === attendu.pages && pages[0] === 'Compression… page 1 sur ' + attendu.pages && pages[pages.length - 1] === 'Compression… page ' + attendu.pages + ' sur ' + attendu.pages, [pages.length, pages[0], pages[pages.length - 1]]);
  const boutons = await page.evaluate(() => window.__boutons.slice());
  v(nom + ' : le bouton a affiché « Compression en cours… »', boutons.indexOf('Compression en cours…') >= 0, boutons);
  // Relecture : memes pages, meme format, contenu conserve
  const vues = attendu.vues || [1, Math.ceil(attendu.pages / 2), attendu.pages];
  const av = await relire(page, { champ: doc }, vues), ap = await relire(page, { attente: doc }, vues);
  v(nom + ' : même nombre de pages', ap.pages === av.pages && ap.pages === attendu.pages, [av.pages, ap.pages]);
  const pire = ap.formats.reduce((s, f, k) => Math.max(s, Math.abs(f[0] - av.formats[k][0]), Math.abs(f[1] - av.formats[k][1])), 0);
  v(nom + ' : chaque page garde son format (à 0,5 point près)', pire <= 0.5, [pire, av.formats[0], ap.formats[0]]);
  v(nom + ' : format attendu', Math.abs(ap.formats[0][0] - attendu.format[0]) <= 0.5 && Math.abs(ap.formats[0][1] - attendu.format[1]) <= 0.5, ap.formats[0]);
  const ecarts = vues.map(i => Math.round(ecart(av.apercus[i], ap.apercus[i]) * 10) / 10);
  v(nom + ' : les pages relues ressemblent à l’original (écart moyen par blocs < 3 sur 255)', ecarts.every(x => x < 3), ecarts);
  v(nom + ' : aucune page noire ni vide', vues.every(i => moyenne(ap.apercus[i]) > 40 && contraste(ap.apercus[i]) > 3), vues.map(i => [Math.round(moyenne(ap.apercus[i])), Math.round(contraste(ap.apercus[i]))]));
  return { e, origine, ecarts };
}

const SC = {
  // ── La demande : une plaquette trop lourde se compresse seule, puis s'enregistre ──
  async principal(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Concours Lycée Anza');
    await page.fill('#co-ville', 'Agadir');
    await joindre(page, 'dossier', 'leger.pdf');
    let d = await etat(page, 'dossier');
    v('léger : part tel quel (pas de compression)', d.attente && d.attente.nom === 'leger.pdf' && d.attente.octets === fs.statSync(PDF + '/leger.pdf').size && !d.enCours, d);
    v('léger : libellé « nom (0,3 Mo) »', d.label === 'leger.pdf (0,3 Mo)', d.label);
    await joindre(page, 'plaquette', 'plaquette-lourde.pdf');
    await page.waitForFunction(() => coCompressionEnCours(), null, { timeout: 20000 });
    let e = await etat(page, 'plaquette');
    v('pendant : « Enregistrer » attend', e.bouton.coupe && e.bouton.texte === 'Compression en cours…', e.bouton);
    v('pendant : rien en attente pour ce document', !e.attente, e.attente);
    const style = () => page.evaluate(() => { const s = document.getElementById('co-file-plaquette-name').style; return [s.color, s.fontWeight, s.fontSize]; });
    v('pendant : libellé bien visible (orange, gras)', JSON.stringify(await style()) === JSON.stringify(['var(--gold)', '700', '11px']), await style());
    // Enregistrer pendant la compression : rien ne part
    await page.evaluate(() => saveConcours());
    await page.waitForTimeout(200);
    v('pendant : enregistrer ne crée rien', concoursEcrits(m).length === 0, concoursEcrits(m));
    v('pendant : message « Compression en cours »', /Compression en cours/.test((await etat(page, 'plaquette')).toast), (await etat(page, 'plaquette')).toast);
    // La saisie reste possible pendant la compression
    await page.fill('#co-maitre', 'Académie régionale');
    const duree = await finCompression(page);
    const r = await verifierCompression('plaquette lourde', page, 'plaquette', 'plaquette-lourde.pdf', { pages: 30, format: [1190.6, 841.9], vues: [1, 2, 3, 15, 30] });
    const labels0 = await page.evaluate(() => window.__labels.slice());
    const bj = await bilanJpeg(page, 'plaquette-lourde.pdf');
    notes.push('plaquette lourde (30 p., bruit = pire cas) : ' + mo(r.origine) + ' → ' + mo(r.e.attente.octets) + ' en ' + duree.toFixed(0) + ' s ; ' + resume(bj) + ' ; écarts ' + JSON.stringify(r.ecarts));
    verifierQualite('plaquette lourde', bj, r.e.attente.octets);
    v('plaquette lourde : la place restante a servi (des pages ont été remontées)', bj.reprises > 0 && bj.somme > bj.passe1, bj);
    v('plaquette lourde : pas d’essais inutiles (≤ 8 images par page)', bj.maxEssais <= 8, bj);
    v('plaquette lourde : libellés « Finition… » puis « Assemblage du PDF… »', labels0.some(l => /^Finition… \d+ sur \d+$/.test(l)) && labels0.indexOf('Assemblage du PDF…') >= 0, labels0.slice(-6));
    await morceau(page, { champ: 'plaquette' }, 3, 'lourde-p3-original.png', [0.03, 0.03, 900, 520]);
    await morceau(page, { attente: 'plaquette' }, 3, 'lourde-p3-copie.png', [0.03, 0.03, 900, 520]);
    v('après : libellé lisible, plus en orange', JSON.stringify(await style()) === JSON.stringify(['var(--text-dim)', '', '11px']), await style());
    await page.screenshot({ path: SORTIE + '/principal-apres-compression.png' });

    // 1er essai : le stockage refuse → pas de « Ajouté », la fenêtre reste, le fichier reste
    m.echec.depot = true;
    await page.click('#co-save-btn');
    await page.waitForFunction(() => document.getElementById('co-save-btn').dataset.envoi !== '1', null, { timeout: 120000 });
    await page.waitForTimeout(200);
    e = await etat(page, 'plaquette');
    const posts1 = m.req.filter(q => q.table === 'concours' && q.meth === 'POST').length;
    v('envoi refusé : le concours est créé une fois', posts1 === 1 && m.data.concours.length === 1, [posts1, m.data.concours.length]);
    v('envoi refusé : message qui nomme les fichiers', /Concours enregistré, mais fichier non envoyé : Dossier \(erreur 500\), Plaquette \(erreur 500\)/.test(e.toast), e.toast);
    v('envoi refusé : pas de « Ajouté »', !/Ajouté/.test(e.toast) && !(await page.evaluate(() => window.__toasts.some(t => /Ajouté|Modifié/.test(t)))), e.toast);
    v('envoi refusé : la fenêtre reste ouverte', e.ouverte, e);
    v('envoi refusé : le fichier compressé reste en attente', e.attente && e.attente.octets === r.e.attente.octets, e.attente);
    v('envoi refusé : la fiche pointe sur le concours créé', e.editId === String(m.data.concours[0].id), e.editId);
    v('envoi refusé : rien n’est rattaché au concours', !m.data.concours[0].file_plaquette && !m.data.concours[0].file_dossier, m.data.concours[0]);
    v('envoi refusé : le concours apparaît dans la liste', (await page.evaluate(() => document.getElementById('concours-grid').innerText)).indexOf('Concours Lycée Anza') >= 0);
    v('envoi refusé : « Enregistrer » redevient disponible', !e.bouton.coupe && e.bouton.texte === 'Enregistrer', e.bouton);
    await page.screenshot({ path: SORTIE + '/principal-envoi-refuse.png' });

    // 2e essai : tout part, sans doublon
    delete m.echec.depot;
    const avant = (m.depots || []).length;
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 180000 });
    await page.waitForTimeout(300);
    const posts2 = m.req.filter(q => q.table === 'concours' && q.meth === 'POST').length;
    v('2e essai : pas de deuxième concours', posts2 === 1 && m.data.concours.length === 1, [posts2, m.data.concours.length]);
    const co = m.data.concours[0];
    v('2e essai : chemin de la plaquette écrit', /^concours\/\d+\/plaquette_\d+_plaquette-lourde-compresse\.pdf$/.test(co.file_plaquette || ''), co.file_plaquette);
    v('2e essai : chemin du dossier écrit', /^concours\/\d+\/dossier_\d+_leger\.pdf$/.test(co.file_dossier || ''), co.file_dossier);
    v('2e essai : cases cochées et champs écrits', co.doc_plaquette === true && co.doc_dossier === true && co.maitre_ouvrage === 'Académie régionale' && co.ville === 'Agadir', co);
    const envois = await page.evaluate(() => window.__envois.map(x => ({ url: x.url.replace(/^.*admin-docs\//, ''), type: x.type, taille: x.taille })));
    const bons = envois.slice(-2);
    v('2e essai : deux dépôts au stockage', (m.depots || []).length - avant === 2, m.depots);
    v('2e essai : la plaquette déposée est la copie compressée', bons.some(x => /plaquette_/.test(x.url) && x.taille === r.e.attente.octets && x.taille <= LIMITE), bons);
    v('2e essai : le dossier déposé est l’original', bons.some(x => /dossier_/.test(x.url) && x.taille === fs.statSync(PDF + '/leger.pdf').size), bons);
    const toasts = await page.evaluate(() => window.__toasts.slice());
    v('2e essai : « Ajouté ✓ » (c’est une création)', toasts[toasts.length - 1] === 'Ajouté ✓', toasts.slice(-3));
    v('2e essai : une seule notification à l’équipe', m.req.filter(q => q.table === 'activity_log' && q.meth === 'POST' && q.corps && q.corps.action_type === 'add_concours').length === 1);
    v('2e essai : la carte montre les deux documents', await page.evaluate(() => { const t = document.getElementById('concours-grid').innerHTML; return /openConcoursDoc\(\d+,\s*'plaquette'\)/.test(t) && /openConcoursDoc\(\d+,\s*'dossier'\)/.test(t); }), await page.evaluate(() => document.getElementById('concours-grid').innerHTML.slice(0, 1500)));
    propre('principal', o);
    await o.ctx.close();
  },

  // ── Une plaquette de 211 Mo faite de « rendus » (cas courant : la meilleure qualité tient) ──
  async photos(b) {
    const o = await page0(b, ORDI), { page } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Plaquette photos');
    await joindre(page, 'plaquette', 'plaquette-photos.pdf');
    const duree = await finCompression(page);
    const r = await verifierCompression('plaquette photos', page, 'plaquette', 'plaquette-photos.pdf', { pages: 14, format: [1190.6, 841.9], vues: [1, 7, 14] });
    const bj = await bilanJpeg(page, 'plaquette-photos.pdf');
    notes.push('plaquette photos (14 p.) : ' + mo(r.origine) + ' → ' + mo(r.e.attente.octets) + ' en ' + duree.toFixed(0) + ' s ; ' + resume(bj) + ' ; écarts ' + JSON.stringify(r.ecarts));
    verifierQualite('plaquette photos', bj, r.e.attente.octets);
    await morceau(page, { champ: 'plaquette' }, 1, 'photos-p1-original.png', [0.30, 0.35, 900, 520]);
    await morceau(page, { attente: 'plaquette' }, 1, 'photos-p1-copie.png', [0.30, 0.35, 900, 520]);
    propre('photos', o);
    await o.ctx.close();
  },

  // ── Un panneau A0 d'une page ──
  async a0(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Panneau A0');
    await joindre(page, 'a0', 'panneau-a0.pdf');
    const duree = await finCompression(page);
    const r = await verifierCompression('panneau A0', page, 'a0', 'panneau-a0.pdf', { pages: 1, format: [2383.9, 3370.4], vues: [1] });
    const bj = await bilanJpeg(page, 'panneau-a0.pdf');
    notes.push('panneau A0 (1 p.) : ' + mo(r.origine) + ' → ' + mo(r.e.attente.octets) + ' en ' + duree.toFixed(0) + ' s ; ' + resume(bj) + ' ; largeur du dessin ' + bj.largeur0 + ' ; écarts ' + JSON.stringify(r.ecarts));
    verifierQualite('panneau A0', bj, r.e.attente.octets);
    await morceau(page, { champ: 'a0' }, 1, 'a0-original.png', [0.02, 0.02, 900, 520]);
    await morceau(page, { attente: 'a0' }, 1, 'a0-copie.png', [0.02, 0.02, 900, 520]);
    v('panneau A0 : dessin plafonné (≤ 24 millions de points)', (await page.evaluate(() => window.__jpeg.filter(x => x.w).every(x => x.w * x.h <= 24.1e6))), await page.evaluate(() => window.__jpeg.filter(x => x.w).map(x => [x.w, x.h])));
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 180000 });
    v('panneau A0 : chemin écrit dans file_a0', /^concours\/\d+\/a0_\d+_panneau-a0-compresse\.pdf$/.test(m.data.concours[0].file_a0 || ''), m.data.concours[0]);
    propre('a0', o);
    await o.ctx.close();
  },

  // ── La fonction seule, avec des limites qui obligent à réduire les pages ──
  async algo(b) {
    const o = await page0(b, ORDI), { page } = o;
    await page.evaluate(() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'essai-fichier'; i.style.display = 'none'; document.body.appendChild(i); });
    const lancer = (max, arret) => page.evaluate(async ([max, arret]) => {
      const f = document.getElementById('essai-fichier').files[0], t0 = performance.now();
      try {
        const r = await window.s33CompresserPdfSous(f, max, arret ? (i, n, e) => (e === 1 && i >= arret ? false : undefined) : null);
        return { ok: true, octets: r.octets, pages: r.pages, paliers: r.detail.map(d => d.palier), qualites: r.detail.map(d => d.q), ms: Math.round(performance.now() - t0) };
      } catch (e) { return { ok: false, message: e.message, s33: !!e.s33, annule: !!e.annule, ms: Math.round(performance.now() - t0) }; }
    }, [max, arret || 0]);
    await page.setInputFiles('#essai-fichier', PDF + '/plaquette-lourde.pdf');

    // a) 12 Mo pour 30 pages lourdes : il faut réduire les pages
    const M12 = 12 * 1024 * 1024;
    let r = await lancer(M12);
    v('12 Mo : la compression aboutit', r.ok && r.pages === 30, r);
    v('12 Mo : le résultat tient sous la limite', r.ok && r.octets <= M12, r.octets);
    v('12 Mo : des pages ont été réduites (palier ≥ 1)', r.ok && Math.max(...r.paliers) >= 1, r.paliers);
    let bj = await bilanJpeg(page, 'plaquette-lourde.pdf', M12);
    notes.push('fonction seule, limite 12 Mo (30 p.) : ' + mo(r.octets || 0) + ' en ' + (r.ms / 1000).toFixed(0) + ' s ; ' + resume(bj) + ' ; largeurs ' + JSON.stringify(bj.largeurs));
    verifierQualite('12 Mo', bj, r.octets || 0);
    v('12 Mo : la place restante est utilisée (> 90 % de la cible)', bj.somme > bj.cible * 0.9, [bj.somme, bj.cible]);
    v('12 Mo : pas plus de 9 images essayées par page', bj.maxEssais <= 9, bj.maxEssais);
    const av = await relire(page, { id: 'essai-fichier' }, [1, 3, 30]), ap = await relire(page, { dernier: true }, [1, 3, 30]);
    v('12 Mo : mêmes pages, mêmes formats', ap.pages === 30 && ap.formats.every((f, k) => Math.abs(f[0] - av.formats[k][0]) <= 0.5 && Math.abs(f[1] - av.formats[k][1]) <= 0.5), [ap.pages, ap.formats[0]]);
    const ec = [1, 3, 30].map(i => Math.round(ecart(av.apercus[i], ap.apercus[i]) * 10) / 10);
    v('12 Mo : les pages relues ressemblent toujours à l’original', ec.every(x => x < 4), ec);
    await morceau(page, { id: 'essai-fichier' }, 3, 'algo12-p3-original.png', [0.03, 0.03, 900, 520]);
    await morceau(page, { dernier: true }, 3, 'algo12-p3-copie.png', [0.03, 0.03, 900, 520]);
    await morceau(page, { dernier: true }, 1, 'algo12-p1-copie.png', [0.03, 0.03, 900, 520]);

    // b) 1 Mo : impossible, même au plancher → erreur claire, rien n'est rendu
    const M1 = 1024 * 1024;
    r = await lancer(M1);
    v('1 Mo : refus avec un message lisible', !r.ok && r.s33 && !r.annule && r.message === 'Ce PDF reste trop lourd, même compressé (limite 1,0 Mo). Allégez-le avant de le joindre.', r);
    v('1 Mo : arrêt dès que la limite est dépassée (pas les 30 pages)', (await page.evaluate(() => { const d = window.__jpeg.map(e => e.debut).lastIndexOf('plaquette-lourde.pdf'); return new Set(window.__jpeg.slice(d + 1).filter(e => e.page).map(e => e.page)).size; })) < 15, r.ms);
    bj = await bilanJpeg(page, 'plaquette-lourde.pdf', M1);
    v('1 Mo : chaque page lourde est allée jusqu’au plancher (72 points par pouce au moins)', bj.largeurs.length >= 3 && bj.largeurs[bj.largeurs.length - 1] >= 1190 && bj.largeurs[bj.largeurs.length - 1] < 1190 / 0.8, bj.largeurs);
    notes.push('fonction seule, limite 1 Mo : « ' + r.message + ' » en ' + (r.ms / 1000).toFixed(0) + ' s ; largeurs essayées ' + JSON.stringify(bj.largeurs));

    // b2) 3 Mo : toutes les pages passent, mais le total dépasse → le poids atteint est annoncé
    const M3 = 3 * 1024 * 1024;
    r = await lancer(M3);
    v('3 Mo : refus qui annonce le poids atteint', !r.ok && r.s33 && /^Ce PDF reste trop lourd, même compressé( : \d+,\d Mo)? \(limite 3,0 Mo\)\. Allégez-le avant de le joindre\.$/.test(r.message), r);
    notes.push('fonction seule, limite 3 Mo : « ' + r.message + ' » en ' + (r.ms / 1000).toFixed(0) + ' s');

    // c) arrêt demandé à la page 4
    r = await lancer(49 * 1024 * 1024, 4);
    v('arrêt : erreur « annulée », pas un message d’échec', !r.ok && r.annule && r.s33 && r.message === 'Compression annulée.', r);
    const apres = await page.evaluate(async () => { const a = window.__jpeg.length; await new Promise(r => setTimeout(r, 2000)); return window.__jpeg.length - a; });
    v('arrêt : plus aucune image fabriquée ensuite', apres === 0, apres);

    // d) un PDF léger passe aussi par la fonction sans casse
    await page.setInputFiles('#essai-fichier', PDF + '/leger.pdf');
    r = await lancer(49 * 1024 * 1024);
    v('PDF léger : 2 pages rendues à la meilleure qualité', r.ok && r.pages === 2 && r.qualites.every(q => q === 0.85) && r.paliers.every(p => p === 0), r);
    propre('algo', o);
    await o.ctx.close();
  },

  // ── Des pages de formats différents dans le même PDF ──
  async mixte(b) {
    const o = await page0(b, ORDI), { page } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Formats mélangés');
    await joindre(page, 'a3', 'mixte.pdf');
    const duree = await finCompression(page);
    const r = await verifierCompression('formats mélangés', page, 'a3', 'mixte.pdf', { pages: 16, format: [1190.6, 841.9], vues: [1, 2, 3, 4] });
    const bj = await bilanJpeg(page, 'mixte.pdf');
    notes.push('formats mélangés (16 p.) : ' + mo(r.origine) + ' → ' + mo(r.e.attente.octets) + ' en ' + duree.toFixed(0) + ' s ; ' + resume(bj) + ' ; écarts ' + JSON.stringify(r.ecarts));
    verifierQualite('formats mélangés', bj, r.e.attente.octets);
    const ap = await relire(page, { attente: 'a3' }, []);
    const voulus = [[1190.6, 841.9], [595.3, 841.9], [841.9, 1190.6], [800, 800]];
    v('formats mélangés : A3 couché, A4 debout, A3 debout, carré — dans cet ordre', ap.formats.every((f, k) => Math.abs(f[0] - voulus[k % 4][0]) <= 0.5 && Math.abs(f[1] - voulus[k % 4][1]) <= 0.5), ap.formats.slice(0, 4));
    propre('mixte', o);
    await o.ctx.close();
  },

  // ── Un dossier scanné de 120 pages, sur téléphone ──
  async scan(b) {
    const o = await page0(b, TEL), { page } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Dossier scanné');
    await joindre(page, 'dossier', 'dossier-scan.pdf');
    await page.waitForFunction(() => /page 5 sur 120/.test(document.getElementById('co-file-dossier-name').textContent), null, { timeout: 60000 });
    await page.screenshot({ path: SORTIE + '/scan-telephone-pendant.png' });
    const duree = await finCompression(page);
    const r = await verifierCompression('dossier scanné', page, 'dossier', 'dossier-scan.pdf', { pages: 120, format: [595.3, 841.9], vues: [1, 60, 120] });
    const bj = await bilanJpeg(page, 'dossier-scan.pdf');
    notes.push('dossier scanné (120 p., téléphone) : ' + mo(r.origine) + ' → ' + mo(r.e.attente.octets) + ' en ' + duree.toFixed(0) + ' s ; ' + resume(bj) + ' ; écarts ' + JSON.stringify(r.ecarts));
    verifierQualite('dossier scanné', bj, r.e.attente.octets);
    await page.screenshot({ path: SORTIE + '/scan-telephone-apres.png' });
    await morceau(page, { champ: 'dossier' }, 60, 'scan-p60-original.png', [0.10, 0.10, 900, 520]);
    await morceau(page, { attente: 'dossier' }, 60, 'scan-p60-copie.png', [0.10, 0.10, 900, 520]);
    v('téléphone : la fenêtre ne déborde pas', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]));
    propre('scan', o);
    await o.ctx.close();
  },

  // ── Ce qui ne peut pas être compressé : on le dit, rien n'est retenu ──
  async refus(b) {
    const o = await page0(b, TEL), { page, m } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Refus');
    const cas = [
      ['illisible.pdf', /Non joint \(50,0 Mo\)\. Ce fichier n.est pas un PDF lisible\./, /Plaquette : compression impossible, le fichier n.est pas joint\. Ce fichier n.est pas un PDF lisible\./],
      ['long.pdf', /Non joint \(63,1 Mo\)\. Ce PDF fait 301 pages\. Au-delà de 300, la compression dans l.app n.est pas possible\./, /compression impossible.*301 pages/],
      ['protege.pdf', /Non joint \(58,6 Mo\)\. Ce PDF est protégé par un mot de passe\./, /compression impossible.*mot de passe/],
    ];
    for (const [f, label, toast] of cas) {
      await joindre(page, 'plaquette', f);
      await finCompression(page, 120000);
      await page.waitForTimeout(150);
      const e = await etat(page, 'plaquette');
      v(f + ' : libellé qui explique', label.test(e.label), e.label);
      v(f + ' : message affiché', toast.test(e.toast), e.toast);
      v(f + ' : aucun fichier retenu', !e.attente, e.attente);
      v(f + ' : le champ est vidé (on peut rechoisir)', e.champ === '', e.champ);
      v(f + ' : « Enregistrer » disponible', !e.bouton.coupe && e.bouton.texte === 'Enregistrer' && !e.enCours, e.bouton);
      const st = await page.evaluate(() => { const s = document.getElementById('co-file-plaquette-name').style; return [s.color, s.fontWeight]; });
      v(f + ' : libellé en rouge', st[0] === 'var(--red)' && st[1] === '700', st);
      if (f === 'illisible.pdf') await page.screenshot({ path: SORTIE + '/refus-telephone.png' });
    }
    // Enregistrer quand meme : le concours part sans ce fichier, et le dit simplement
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 30000 });
    v('après un refus : concours enregistré sans fichier', m.data.concours.length === 1 && !m.data.concours[0].file_plaquette && (m.depots || []).length === 0, [m.data.concours, m.depots]);
    // Apres un refus, un PDF leger se joint normalement
    await ouvrirFenetre(page, m.data.concours[0].id);
    await joindre(page, 'plaquette', 'illisible.pdf');
    await finCompression(page, 120000);
    await joindre(page, 'plaquette', 'leger.pdf');
    await page.waitForTimeout(200);
    const e = await etat(page, 'plaquette');
    v('après un refus : un PDF léger se joint', e.attente && e.attente.nom === 'leger.pdf' && e.label === 'leger.pdf (0,3 Mo)', e);
    // Un fichier qui n'est pas un PDF
    await page.setInputFiles('#co-file-a3', { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
    await page.waitForTimeout(150);
    v('pas un PDF : refusé comme avant', /Seuls les PDF sont acceptés/.test((await etat(page, 'a3')).toast) && !(await etat(page, 'a3')).attente);
    propre('refus', o);
    await o.ctx.close();
  },

  // ── Changer d'avis pendant la compression ──
  async annuler(b) {
    const o = await page0(b, ORDI), { page, m } = o;
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Annuler');
    const attendrePage = n => page.waitForFunction(k => new RegExp('page ' + k + ' sur').test(document.getElementById('co-file-plaquette-name').textContent), n, { timeout: 60000 });
    // Apres un arret : plus aucune image n'est fabriquee (silence de 2 s atteint en moins de 6 s),
    // et la compression n'est pas allee plus loin que la page suivante.
    const calme = async () => {
      const t0 = Date.now(); let n0 = await page.evaluate(() => window.__jpeg.filter(e => e.w).length), stable = Date.now();
      while (Date.now() - t0 < 8000) {
        await page.waitForTimeout(250);
        const n1 = await page.evaluate(() => window.__jpeg.filter(e => e.w).length);
        if (n1 !== n0) { n0 = n1; stable = Date.now(); }
        else if (Date.now() - stable >= 2000) break;
      }
      const derniere = await page.evaluate(() => { const d = window.__jpeg.map(e => (e.debut ? 1 : 0)).lastIndexOf(1); return Math.max(0, ...window.__jpeg.slice(d + 1).filter(e => e.page).map(e => e.page)); });
      return (Date.now() - stable >= 2000 && stable - t0 < 6000 && derniere <= 5) ? 0 : { arretApres: stable - t0, dernierePage: derniere };
    };

    // 1) Decocher la case
    await joindre(page, 'plaquette', 'plaquette-lourde.pdf');
    await attendrePage(3);
    await decocher(page, 'plaquette');
    await page.waitForTimeout(1500);
    let e = await etat(page, 'plaquette');
    v('case décochée : la compression s’arrête', (await calme()) === 0 && !e.enCours, e);
    v('case décochée : rien en attente, libellé remis', !e.attente && e.label === 'Joindre le PDF', e);
    v('case décochée : « Enregistrer » disponible', !e.bouton.coupe && e.bouton.texte === 'Enregistrer', e.bouton);
    v('case décochée : aucun message d’erreur', !(await page.evaluate(() => window.__toasts.some(t => /impossible/.test(t)))), await page.evaluate(() => window.__toasts));

    // 2) Choisir un autre fichier pendant la compression
    await joindre(page, 'plaquette', 'plaquette-lourde.pdf');
    await attendrePage(3);
    await page.setInputFiles('#co-file-plaquette', PDF + '/leger.pdf');
    await page.waitForTimeout(1500);
    e = await etat(page, 'plaquette');
    v('autre fichier : c’est lui qui est retenu', e.attente && e.attente.nom === 'leger.pdf' && e.label === 'leger.pdf (0,3 Mo)', e);
    v('autre fichier : l’ancienne compression s’arrête', (await calme()) === 0 && !e.enCours, e);
    v('autre fichier : le libellé ne revient pas en arrière', (await etat(page, 'plaquette')).label === 'leger.pdf (0,3 Mo)');
    v('autre fichier : « Enregistrer » disponible', !e.bouton.coupe && e.bouton.texte === 'Enregistrer', e.bouton);

    // 3) Deux documents a la fois : le bouton attend les deux
    await joindre(page, 'a3', 'plaquette-lourde.pdf');
    await joindre(page, 'a0', 'panneau-a0.pdf');
    await page.waitForFunction(() => !_coCompression.a0.enCours, null, { timeout: 240000, polling: 200 }).catch(() => {});
    const milieu = await page.evaluate(() => ({ a3: _coCompression.a3.enCours, a0: _coCompression.a0.enCours, b: document.getElementById('co-save-btn').disabled, t: document.getElementById('co-save-btn').textContent }));
    if (milieu.a3) v('deux compressions : le bouton attend la plus longue', milieu.b && milieu.t === 'Compression en cours…', milieu);
    await finCompression(page);
    const e3 = await etat(page, 'a3'), e0 = await etat(page, 'a0');
    v('deux compressions : les deux copies sont prêtes', e3.attente && e0.attente && e3.attente.octets <= LIMITE && e0.attente.octets <= LIMITE && /compresse\.pdf$/.test(e3.attente.nom) && /panneau-a0-compresse\.pdf$/.test(e0.attente.nom), [e3.attente, e0.attente]);
    v('deux compressions : « Enregistrer » disponible à la fin', !e3.bouton.coupe && e3.bouton.texte === 'Enregistrer', e3.bouton);

    // 4) Fermer la fenetre pendant la compression
    await decocher(page, 'a3'); await decocher(page, 'a0');
    await joindre(page, 'plaquette', 'plaquette-lourde.pdf');
    await attendrePage(3);
    await page.click('#concours-modal .modal-close');
    await page.waitForTimeout(1500);
    v('fenêtre fermée : la compression s’arrête', (await calme()) === 0 && !(await page.evaluate(() => coCompressionEnCours())));
    v('fenêtre fermée : rien n’est enregistré', concoursEcrits(m).length === 0, concoursEcrits(m));
    await ouvrirFenetre(page);
    e = await etat(page, 'plaquette');
    v('fenêtre rouverte : fiche propre', !e.attente && e.label === 'Joindre le PDF' && !e.bouton.coupe && e.bouton.texte === 'Enregistrer', e);
    propre('annuler', o);
    await o.ctx.close();
  },

  // ── La base refuse : on le dit, la saisie reste ──
  async base(b) {
    const existant = [{ id: 41, type: 'concours', status: 'soumis', title: 'Médiathèque Tiznit', maitre_ouvrage: 'Commune', ville: 'Tiznit', doc_plaquette: true, file_plaquette: 'concours/41/plaquette_1_ancienne.pdf', doc_dossier: false, file_dossier: null, doc_a3: false, file_a3: null, doc_a0: false, file_a0: null, created_at: new Date().toISOString() }];
    const o = await page0(b, TEL, existant), { page, m } = o;
    // 1) Creation refusee
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Stade Inezgane');
    await joindre(page, 'plaquette', 'leger.pdf');
    m.echec['POST concours'] = 500;
    await page.click('#co-save-btn');
    await page.waitForFunction(() => document.getElementById('co-save-btn').dataset.envoi !== '1' && document.getElementById('co-save-btn').textContent === 'Enregistrer', null, { timeout: 30000 });
    await page.waitForTimeout(200);
    let e = await etat(page, 'plaquette');
    v('création refusée : message', /Concours non enregistré|Enregistrement non abouti/.test(e.toast), e.toast);
    v('création refusée : pas de « Ajouté »', !(await page.evaluate(() => window.__toasts.some(t => /Ajouté|Modifié/.test(t)))), await page.evaluate(() => window.__toasts));
    v('création refusée : fenêtre ouverte, saisie et fichier gardés', e.ouverte && e.attente && e.attente.nom === 'leger.pdf' && (await page.inputValue('#co-title')) === 'Stade Inezgane' && e.editId === '', e);
    v('création refusée : aucun dépôt, rien dans la liste', (m.depots || []).length === 0 && m.data.concours.length === 1 && (await page.evaluate(() => db.concours.length)) === 1, [m.depots, m.data.concours.length]);
    delete m.echec['POST concours'];
    await page.waitForTimeout(5200);
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 30000 });
    v('création : 2e essai réussi, une seule ligne en plus', m.data.concours.length === 2 && /plaquette_\d+_leger\.pdf$/.test(m.data.concours[1].file_plaquette || ''), m.data.concours);

    // 2) Le fichier est parti mais le rattachement est refuse
    await ouvrirFenetre(page);
    await page.fill('#co-title', 'Marché Dcheira');
    await joindre(page, 'a3', 'leger.pdf');
    m.echec['PATCH concours'] = 500;
    await page.click('#co-save-btn');
    await page.waitForFunction(() => document.getElementById('co-save-btn').dataset.envoi !== '1' && document.getElementById('co-save-btn').textContent === 'Enregistrer', null, { timeout: 30000 });
    await page.waitForTimeout(200);
    e = await etat(page, 'a3');
    v('rattachement refusé : message, pas de « Ajouté »', /Enregistrement non (terminé|abouti)/.test(e.toast), e.toast);
    v('rattachement refusé : fenêtre ouverte, chemin retenu pour le 2e essai', e.ouverte && /a3_\d+_leger\.pdf$/.test(e.fp) && !e.attente && e.editId !== '', e);
    const depotsAvant = (m.depots || []).length;
    delete m.echec['PATCH concours'];
    await page.waitForTimeout(5200);
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 30000 });
    v('rattachement : 2e essai sans renvoyer le fichier, sans doublon', (m.depots || []).length === depotsAvant && m.data.concours.length === 3 && /a3_\d+_leger\.pdf$/.test(m.data.concours[2].file_a3 || ''), [m.depots, m.data.concours]);

    // 3) Modification refusee
    await ouvrirFenetre(page, 41);
    v('modifier : le fichier déjà joint est rappelé', (await etat(page, 'plaquette')).label === 'plaquette_1_ancienne.pdf');
    await page.fill('#co-ville', 'Tiznit centre');
    m.echec['PATCH concours'] = 500;
    await page.click('#co-save-btn');
    await page.waitForFunction(() => document.getElementById('co-save-btn').dataset.envoi !== '1' && document.getElementById('co-save-btn').textContent === 'Enregistrer', null, { timeout: 30000 });
    await page.waitForTimeout(200);
    e = await etat(page, 'plaquette');
    v('modification refusée : message, fenêtre ouverte', /Enregistrement non (terminé|abouti)/.test(e.toast) && e.ouverte, e);
    v('modification refusée : la liste garde l’ancienne valeur', (await page.evaluate(() => db.concours.find(c => c.id === 41).ville)) === 'Tiznit', await page.evaluate(() => db.concours.find(c => c.id === 41).ville));
    delete m.echec['PATCH concours'];
    await page.waitForTimeout(5200);
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 30000 });
    const toasts = await page.evaluate(() => window.__toasts.slice());
    v('modification : 2e essai « Modifié ✓ »', toasts[toasts.length - 1] === 'Modifié ✓' && m.data.concours[0].ville === 'Tiznit centre' && m.data.concours[0].file_plaquette === 'concours/41/plaquette_1_ancienne.pdf', [toasts.slice(-2), m.data.concours[0]]);
    propre('base', o);
    await o.ctx.close();
  },

  // ── Remplacer la plaquette d'un concours existant par une trop lourde ──
  async modifier(b) {
    const existant = [{ id: 41, type: 'concours', status: 'soumis', title: 'Médiathèque Tiznit', maitre_ouvrage: 'Commune', ville: 'Tiznit', doc_plaquette: true, file_plaquette: 'concours/41/plaquette_1_ancienne.pdf', doc_dossier: false, file_dossier: null, doc_a3: false, file_a3: null, doc_a0: false, file_a0: null, created_at: new Date().toISOString() }];
    const o = await page0(b, ORDI, existant), { page, m } = o;
    await ouvrirFenetre(page, 41);
    await joindre(page, 'plaquette', 'plaquette-photos.pdf');
    await finCompression(page);
    const e = await etat(page, 'plaquette');
    await page.click('#co-save-btn');
    await page.waitForFunction(() => !document.getElementById('concours-modal').classList.contains('open'), null, { timeout: 180000 });
    await page.waitForTimeout(200);
    const toasts = await page.evaluate(() => window.__toasts.slice());
    v('remplacer : « Modifié ✓ », pas de nouvelle ligne', toasts[toasts.length - 1] === 'Modifié ✓' && m.data.concours.length === 1 && m.req.filter(q => q.table === 'concours' && q.meth === 'POST').length === 0, toasts.slice(-2));
    v('remplacer : nouveau chemin écrit', /^concours\/41\/plaquette_\d+_plaquette-photos-compresse\.pdf$/.test(m.data.concours[0].file_plaquette || ''), m.data.concours[0].file_plaquette);
    const envois = await page.evaluate(() => window.__envois.map(x => ({ url: x.url.replace(/^.*admin-docs\//, ''), taille: x.taille })));
    v('remplacer : la copie déposée tient sous 49 Mo', envois.length === 1 && envois[0].taille === e.attente.octets && envois[0].taille <= LIMITE, envois);
    v('remplacer : le bouton a montré « Envoi : Plaquette… »', (await page.evaluate(() => window.__boutons.slice())).indexOf('Envoi : Plaquette…') >= 0, await page.evaluate(() => window.__boutons.slice()));
    propre('modifier', o);
    await o.ctx.close();
  },
};

(async () => {
  const voulus = process.argv.slice(2);
  const b = await navigateur();
  for (const nom of (voulus.length ? voulus : Object.keys(SC))) {
    const t0 = Date.now(), avant = R.ok + R.ko;
    try { await SC[nom](b); }
    catch (e) { v(nom + ' : le scénario va au bout', false, String(e && e.stack || e).slice(0, 600)); }
    console.log('· ' + nom + ' : ' + (R.ok + R.ko - avant) + ' vérifications, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  }
  await b.close();
  notes.forEach(n => console.log('  ' + n));
  R.lignes.forEach(l => console.log(l));
  console.log('\n' + R.ok + ' réussies, ' + R.ko + ' échec(s)');
  process.exit(R.ko ? 1 : 0);
})();
