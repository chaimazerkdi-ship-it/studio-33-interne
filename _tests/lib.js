// Outils communs des tests de l'app (Playwright, serveur simule).
// Rien n'est envoye au vrai serveur : toutes les demandes vers Supabase sont
// interceptees et servies depuis `m.data` ; les donnees sont inventees.
//
//   const { monde, ouvrir, navigateur, verif } = require('./lib.js');
//   const m = monde('admin');            // 'admin', 'zineb' (membre) ou 'stage' (acces limite)
//   const b = await navigateur();
//   const { page, erreurs } = await ouvrir(b, m, { vp: { width: 390, height: 844 } });
//
// m.data[table]      lignes servies et modifiees par les ecritures
// m.req              journal des demandes REST ({ meth, table, q, corps })
// m.depots           chemins deposes au stockage ; window.__envois dans la page
//                    donne pour chacun { url, type, taille, sha256 }
// m.echec['POST concours'] = 500   fait echouer une ecriture ; m.echec.depot le stockage
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RACINE = path.resolve(__dirname, '..');
const ORIGINE = 'http://localhost:8781';
// Copies locales des bibliotheques et gros fichiers d'essai : hors du depot
const CACHE = process.env.S33_TESTS_CACHE || path.join(os.tmpdir(), 's33-tests');
const CDN = path.join(CACHE, 'cdn'), PDFS = path.join(CACHE, 'pdf'), SORTIE = path.join(CACHE, 'sortie');
[CDN, PDFS, SORTIE].forEach(d => fs.mkdirSync(d, { recursive: true }));

const BIBLIOTHEQUES = {
  'pdf.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'pdf.worker.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'jspdf.umd.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'jspdf.plugin.autotable.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js',
};
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const telecharger = (url, dest) => execFileSync('curl', ['-sSfL', '--max-time', '60', '-A', UA, '-o', dest, url]);

// Telecharge une fois les bibliotheques et la police des icones (sinon les
// icones s'affichent en toutes lettres dans les captures).
function preparer() {
  for (const [nom, url] of Object.entries(BIBLIOTHEQUES)) {
    const p = path.join(CDN, nom);
    if (!fs.existsSync(p) || fs.statSync(p).size < 1000) telecharger(url, p);
  }
  const css = path.join(CDN, 'icones.css'), woff = path.join(CDN, 'icones.woff2');
  if (!fs.existsSync(css) || !fs.existsSync(woff)) {
    try {
      const brut = path.join(CDN, 'icones-brut.css');
      telecharger('https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20,400..700,0,0', brut);
      const t = fs.readFileSync(brut, 'utf8');
      const u = (t.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/) || [])[1];
      if (u) { telecharger(u, woff); fs.writeFileSync(css, t.replace(u, 'https://fonts.gstatic.com/s/materialsymbols/local.woff2')); }
    } catch (e) { console.log('(police des icônes non téléchargée : ' + String(e.message).slice(0, 80) + ')'); }
  }
}

const EQUIPE = [
  { id: 1, user_id: 'uid-admin', username: 'admin', display_name: 'Chaima Zerkdi', role: 'admin', active: true, permissions: {} },
  { id: 5, user_id: 'uid-zineb', username: 'zineb', display_name: 'Zineb', role: 'member', active: true, permissions: { sections: {} } },
  { id: 8, user_id: 'uid-stage', username: 'stage', display_name: 'Stagiaire', role: 'member', active: true, permissions: { acces_limite: true } },
];

function monde(qui) {
  const now = new Date().toISOString();
  return {
    qui: qui || 'admin', req: [], echec: {}, seq: 1000, depots: [],
    data: {
      team_members: EQUIPE.map(x => Object.assign({}, x)),
      clients: [{ id: 11, name: 'Famille Alaoui', links: [], communications: [] }],
      projects: [
        { id: 201, name: 'Villa Souss', client_id: 11, archived: false, phase: 'Chantier', type: 'Villa', budget: 100000, tasks: [], updated_at: now, chantier: null, pinned: false },
        { id: 202, name: 'Plaquette CRI — GH en R+4', client_id: 11, archived: false, phase: 'ESQ', type: 'Résidence', budget: 80000, tasks: [], updated_at: now, chantier: null, pinned: false },
      ],
      media: [],
    },
  };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
// Une image et un PDF minuscules, servis a la place des fichiers du stockage
const IMAGE_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PDF_MINI = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n164\n%%EOF\n', 'latin1');

async function navigateur() {
  preparer();
  const { chromium } = require('playwright');
  return chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--no-proxy-server', '--js-flags=--max-old-space-size=6144'] });
}

// Ouvre l'app (fichiers du depot, sans serveur) et connecte `m.qui`.
// opts : { vp, dpr, nuit, fichier (autre index.html a tester), sansConnexion }
async function ouvrir(b, m, opts = {}) {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: opts.vp || { width: 390, height: 844 }, deviceScaleFactor: opts.dpr || 1, acceptDownloads: true });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(String(e.message).slice(0, 300)));
  page.on('console', c => { if (c.type() === 'error' && !/Failed to load resource|Supabase (GET|POST|PATCH|DELETE)|\[sbFetch\]|net::ERR/.test(c.text())) (m.consoles = m.consoles || []).push(c.text().slice(0, 300)); });
  page.on('dialog', d => (m.refuser ? d.dismiss() : d.accept()));
  // Copie de ce qui part au stockage : adresse, type, taille, empreinte
  await page.addInitScript(() => {
    window.__envois = [];
    const f0 = window.fetch;
    window.fetch = function(url, o) {
      try {
        if (typeof url === 'string' && url.indexOf('/storage/v1/object/admin-docs/') >= 0 && o && o.method === 'POST' && o.body instanceof Blob) {
          const rec = { url: url, type: o.body.type, taille: o.body.size, sha256: null };
          window.__envois.push(rec);
          o.body.arrayBuffer().then(buf => crypto.subtle.digest('SHA-256', buf)).then(h => { rec.sha256 = Array.from(new Uint8Array(h)).map(x => x.toString(16).padStart(2, '0')).join(''); }).catch(() => { rec.sha256 = 'erreur'; });
        }
      } catch (_) {}
      return f0.apply(this, arguments);
    };
  });
  // L'app elle-meme : les fichiers du depot
  await page.route(ORIGINE + '/**', r => {
    let rel = decodeURIComponent(new URL(r.request().url()).pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    let f = path.join(RACINE, rel);
    if (opts.fichier && rel === '/index.html') f = opts.fichier;
    if (!f.startsWith(RACINE) && f !== opts.fichier) return r.abort();
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: 'absent' });
    return r.fulfill({ status: 200, contentType: TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await page.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com/, r => {
    const f = path.join(CDN, r.request().url().split('/').pop().split('?')[0]);
    if (fs.existsSync(f)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(f), headers: { 'access-control-allow-origin': '*' } });
    return r.abort();
  });
  await page.route(/fonts\.googleapis\.com/, r => {
    const css = path.join(CDN, 'icones.css');
    if (/Material/.test(r.request().url()) && fs.existsSync(css)) return r.fulfill({ status: 200, contentType: 'text/css', body: fs.readFileSync(css) });
    return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  await page.route(/fonts\.gstatic\.com/, r => {
    const w = path.join(CDN, 'icones.woff2');
    if (/materialsymbols/.test(r.request().url()) && fs.existsSync(w)) return r.fulfill({ status: 200, contentType: 'font/woff2', body: fs.readFileSync(w), headers: { 'access-control-allow-origin': '*' } });
    return r.abort();
  });
  await page.route('**supabase.co**', async r => {
    const req = r.request(), u = req.url(), meth = req.method();
    const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const j = (o, status = 200, extra) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o), headers: Object.assign({}, CORS, extra || {}) }).catch(() => {});
    if (meth === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS }).catch(() => {});
    const moi = EQUIPE.find(x => x.username === m.qui) || EQUIPE[0];
    if (u.includes('/auth/v1/token')) return j({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: moi.user_id, email: moi.username + '@studio33.ma', user_metadata: { username: moi.username, name: moi.display_name, role: moi.role }, app_metadata: { s33_role: moi.role === 'admin' ? 'admin' : null } } });
    if (u.includes('/auth/v1/')) return j({});
    // ── Stockage ──
    if (u.includes('/storage/v1/object/sign/')) {
      const chemin = decodeURIComponent(u.replace(/^.*\/object\/sign\/admin-docs\//, '').replace(/\?.*$/, ''));
      if (meth === 'POST') {
        if (m.echec.signe) return j({ message: 'x' }, 500);
        return j({ signedURL: '/object/sign/admin-docs/' + chemin + '?token=tok' });
      }
      (m.lus = m.lus || []).push(chemin);
      const pdf = /\.pdf$/i.test(chemin);
      const photo = path.join(PDFS, 'photo.jpg');      // une vraie photo d'essai si elle a ete fabriquee
      if (!pdf && fs.existsSync(photo)) return r.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(photo), headers: CORS }).catch(() => {});
      return r.fulfill({ status: 200, contentType: pdf ? 'application/pdf' : 'image/png', body: pdf ? PDF_MINI : IMAGE_1PX, headers: CORS }).catch(() => {});
    }
    if (u.includes('/storage/v1/object/')) {
      const chemin = decodeURIComponent(u.replace(/^.*\/storage\/v1\/object\//, '').replace(/\?.*$/, ''));
      if (meth === 'DELETE') { (m.retires = m.retires || []).push(chemin); return j({ message: 'ok' }); }
      m.depots.push(chemin.replace(/^admin-docs\//, ''));
      if (m.echec.depot) return j({ statusCode: String(m.echec.depot === true ? 500 : m.echec.depot), error: 'refus', message: 'x' }, m.echec.depot === true ? 500 : m.echec.depot);
      return j({ Key: chemin });
    }
    if (u.includes('/functions/v1/')) return j({ ok: true });
    const mm = u.match(/\/rest\/v1\/([a-z_]+)(?:\?(.*))?$/);
    if (!mm) return j([]);
    const table = mm[1], qs = new URLSearchParams(mm[2] || '');
    let corps = null;
    try { corps = req.postDataJSON(); } catch (_) {}
    m.req.push({ meth, table, q: decodeURIComponent(mm[2] || ''), corps });
    const cle = meth + ' ' + table;
    if (m.echec[cle]) return j({ message: 'upstream connect error' }, m.echec[cle]);
    const filtrer = () => {
      let rows = (m.data[table] || []).slice();
      for (const [k, v] of qs) {
        if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
        let x;
        if ((x = v.match(/^eq\.(.*)$/))) rows = rows.filter(row => String(row[k]) === x[1]);
        else if ((x = v.match(/^in\.\((.*)\)$/))) { const set = x[1].split(','); rows = rows.filter(row => set.includes(String(row[k]))); }
        else if (v === 'is.null') rows = rows.filter(row => row[k] == null);
        else if (v === 'is.true') rows = rows.filter(row => row[k] === true);
        else if (v === 'is.false') rows = rows.filter(row => row[k] === false);
      }
      return rows;
    };
    if (meth === 'GET') {
      let rows = filtrer();
      const order = qs.get('order');
      if (order) { const [col, dir] = order.split(',')[0].split('.'); rows.sort((a, c) => (a[col] > c[col] ? 1 : a[col] < c[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1)); }
      const sel = qs.get('select');
      if (sel && sel !== '*') { const cols = sel.split(','); rows = rows.map(row => { const o = {}; cols.forEach(c => { o[c] = row[c] === undefined ? null : row[c]; }); return o; }); }
      return j(rows, 200, { 'Content-Range': (rows.length ? '0-' + (rows.length - 1) : '*') + '/' + rows.length });
    }
    if (meth === 'PATCH') {
      filtrer().forEach(row => Object.assign(row, corps || {}));
      return r.fulfill({ status: 204, headers: CORS }).catch(() => {});
    }
    if (meth === 'POST') {
      const liste = Array.isArray(corps) ? corps : [corps || {}];
      const crees = liste.map(o => Object.assign({ created_at: new Date().toISOString() }, o, { id: ++m.seq }));
      (m.data[table] = m.data[table] || []).push(...crees);
      return j(crees, 201);
    }
    if (meth === 'DELETE') {
      const partis = filtrer();
      m.data[table] = (m.data[table] || []).filter(row => partis.indexOf(row) < 0);
      return j([]);
    }
    return j([]);
  });
  await page.goto(ORIGINE + '/index.html');
  if (opts.sansConnexion) return { ctx, page, erreurs };
  await page.waitForTimeout(600);
  await page.fill('#auth-user', m.qui); await page.fill('#auth-pass', 'x');
  await page.evaluate(() => login());
  await page.waitForFunction(() => typeof currentUser !== 'undefined' && currentUser && document.getElementById('app') && window._s33ChargementOk !== undefined, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  // La fenetre « Active tes notifications » revient toute seule : elle cacherait l'ecran
  await page.evaluate(() => { const g = document.getElementById('s33-push-gate'); if (g) g.remove(); });
  await page.addStyleTag({ content: '#s33-push-gate{display:none!important;}' });
  if (opts.nuit) await page.evaluate(() => document.documentElement.classList.add('dark'));
  return { ctx, page, erreurs };
}

// Petit compteur de verifications : const { v, bilan } = verif();
function verif() {
  const R = { ok: 0, ko: 0, lignes: [] };
  const v = (nom, cond, detail) => {
    if (cond) R.ok++;
    else { R.ko++; R.lignes.push('ECHEC  ' + nom + (detail !== undefined ? '  → ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')); }
  };
  const bilan = () => { R.lignes.forEach(l => console.log(l)); console.log('\n' + R.ok + ' réussies, ' + R.ko + ' échec(s)'); return R.ko; };
  return { R, v, bilan };
}

module.exports = { RACINE, ORIGINE, CACHE, CDN, PDFS, SORTIE, EQUIPE, monde, ouvrir, navigateur, preparer, verif };
