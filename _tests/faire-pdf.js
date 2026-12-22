// Fabrique de gros PDF d'essai (compression des Concours, documents de projet).
// Tout est invente (bruit, formes, texte) : aucun document du cabinet.
// Les fichiers vont dans le dossier temporaire des tests, pas dans le depot.
// Usage : node _tests/faire-pdf.js [nom ...]   (sans nom : tous ceux qui manquent)
const { chromium } = require('playwright');
const fs = require('fs');
const { PDFS, CDN, preparer } = require('./lib.js');
const OUT = PDFS;
preparer();

const A3P = [1190.55, 841.89], A4 = [595.28, 841.89], A0 = [2383.94, 3370.39];
// type de page : 'bruit' (le pire cas), 'photo' (rendu / photo), 'texte' (leger), 'scan' (papier + texte)
const SPECS = {
  'plaquette-lourde': { format: A3P, pages: Array.from({ length: 30 }, (_, k) => (k % 3 === 2 ? { t: 'texte', px: [2480, 1754], q: 0.9 } : { t: 'bruit', px: [2480, 1754], q: 0.93, amp: 200 })) },
  'plaquette-photos': { format: A3P, pages: Array.from({ length: 14 }, () => ({ t: 'photo', px: [3508, 2480], q: 1 })) },
  'panneau-a0': { format: A0, pages: [{ t: 'tuiles', n: 18, px: [2480, 1754], q: 0.95, amp: 220 }] },
  'dossier-scan': { format: A4, pages: Array.from({ length: 120 }, () => ({ t: 'scan', px: [1240, 1754], q: 0.92 })) },
  'long': { format: A4, pages: Array.from({ length: 301 }, (_, k) => (k < 18 ? { t: 'bruit', px: [1754, 2480], q: 0.93, amp: 200 } : { t: 'memeimage' })) },
  // Formats melanges : A3 couche, A4 debout, A3 debout, carre
  'mixte': { format: A3P, pages: Array.from({ length: 16 }, (_, k) => ({ t: 'bruit', px: [2480, 1754], q: 0.93, amp: 200, format: [A3P, A4, [841.89, 1190.55], [800, 800]][k % 4] })) },
  // Documents de projet : juste au-dessus de l'ancien seuil de 4 Mo, et un PDF de 30 Mo
  'quatre': { format: A3P, pages: [{ t: 'bruit', px: [2480, 1754], q: 0.93, amp: 200 }, { t: 'photo', px: [1754, 1240], q: 0.9 }, { t: 'texte', px: [1754, 1240], q: 0.85 }] },
  'trente': { format: A3P, pages: Array.from({ length: 10 }, (_, k) => (k % 5 === 4 ? { t: 'texte', px: [2480, 1754], q: 0.9 } : { t: 'bruit', px: [2480, 1754], q: 0.93, amp: 200 })) },
  'leger': { format: A3P, pages: [{ t: 'texte', px: [1754, 1240], q: 0.85 }, { t: 'texte', px: [1754, 1240], q: 0.85 }] },
  'protege': { format: A3P, mdp: 'secret', pages: Array.from({ length: 17 }, () => ({ t: 'bruit', px: [2480, 1754], q: 0.93, amp: 200 })) },
};

(async () => {
  const voulus = process.argv.slice(2);
  const noms = (voulus.length ? voulus : Object.keys(SPECS)).filter(n => n !== 'illisible');
  // Un fichier de 50 Mo qui n'est pas un PDF
  if (!voulus.length || voulus.includes('illisible')) {
    const p = OUT + '/illisible.pdf';
    if (!fs.existsSync(p)) {
      const b = Buffer.alloc(50 * 1024 * 1024 + 4096);
      let x = 123456789;
      for (let i = 0; i < b.length; i += 4) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; b.writeInt32LE(x | 0, i); }
      b.write('Ceci n est pas un PDF. ', 0, 'latin1');
      fs.writeFileSync(p, b);
      console.log('illisible.pdf', (b.length / 1048576).toFixed(1) + ' Mo');
    }
  }
  // Une photo d'essai (un « rendu » invente), pour les visionneuses et les captures
  if (!fs.existsSync(OUT + '/photo.jpg')) {
    const bp = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--no-proxy-server'] });
    const pp = await (await bp.newContext({ acceptDownloads: true })).newPage();
    await pp.setContent('<html><body></body></html>');
    const dl = pp.waitForEvent('download', { timeout: 60000 });
    await pp.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1600; c.height = 1067;
      const cx = c.getContext('2d'), W = c.width, H = c.height, u = W / 100;
      let g0 = 24680; const alea = () => { g0 ^= g0 << 13; g0 ^= g0 >>> 17; g0 ^= g0 << 5; return (g0 >>> 0) / 4294967296; };
      const g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6fa3d8'); g.addColorStop(0.55, '#dfe9f2'); g.addColorStop(0.56, '#b9a88c'); g.addColorStop(1, '#6d5f4a');
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      for (let i = 0; i < 14; i++) { const x = alea() * W * 0.9, w = u * (6 + alea() * 16), h = u * (8 + alea() * 26), y = H * 0.56 - h + alea() * u * 6; cx.fillStyle = 'hsl(' + Math.round(20 + alea() * 30) + ',' + Math.round(10 + alea() * 25) + '%,' + Math.round(55 + alea() * 35) + '%)'; cx.fillRect(x, y, w, h); cx.fillStyle = 'rgba(30,40,60,.55)'; for (let a = 0; a < 5; a++) for (let e = 0; e < 6; e++) cx.fillRect(x + w * (0.08 + a * 0.18), y + h * (0.08 + e * 0.15), w * 0.11, h * 0.09); }
      for (let i = 0; i < 160; i++) { cx.fillStyle = 'hsla(' + Math.round(80 + alea() * 60) + ',45%,' + Math.round(20 + alea() * 30) + '%,.85)'; cx.beginPath(); cx.arc(alea() * W, H * (0.6 + alea() * 0.4), u * (0.5 + alea() * 2.2), 0, 7); cx.fill(); }
      c.toBlob(bl => { const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'photo.jpg'; document.body.appendChild(a); a.click(); }, 'image/jpeg', 0.88);
    });
    await (await dl).saveAs(OUT + '/photo.jpg');
    await bp.close();
    console.log('photo.jpg', (fs.statSync(OUT + '/photo.jpg').size / 1024).toFixed(0) + ' Ko');
  }
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--no-proxy-server', '--js-flags=--max-old-space-size=6144'] });
  for (const nom of noms) {
    const spec = SPECS[nom];
    if (!spec) { console.log('inconnu :', nom); continue; }
    const chemin = OUT + '/' + nom + '.pdf';
    if (fs.existsSync(chemin) && !voulus.length) { console.log(nom + '.pdf déjà là', (fs.statSync(chemin).size / 1048576).toFixed(1) + ' Mo'); continue; }
    const ctx = await b.newContext({ acceptDownloads: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('  erreur page :', e.message));
    await page.setContent('<html><body></body></html>');
    await page.addScriptTag({ path: CDN + '/jspdf.umd.min.js' });
    const t0 = Date.now();
    const telechargement = page.waitForEvent('download', { timeout: 600000 });
    const info = await page.evaluate(async ([spec, nom]) => {
      let graine = 987654321;
      const alea = () => { graine ^= graine << 13; graine ^= graine >>> 17; graine ^= graine << 5; return (graine >>> 0) / 4294967296; };
      const toile = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
      const bruit = (c, amp, fond) => {
        const cx = c.getContext('2d');
        const im = cx.getImageData(0, 0, c.width, c.height), d = im.data;
        for (let i = 0; i < d.length; i += 4) {
          graine ^= graine << 13; graine ^= graine >>> 17; graine ^= graine << 5;
          const r = graine & 255, g = (graine >>> 8) & 255, bl = (graine >>> 16) & 255;
          if (fond) { d[i] = Math.max(0, Math.min(255, d[i] + (r - 128) * amp / 255)); d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + (g - 128) * amp / 255)); d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + (bl - 128) * amp / 255)); }
          else { d[i] = 128 + (r - 128) * amp / 255; d[i + 1] = 128 + (g - 128) * amp / 255; d[i + 2] = 128 + (bl - 128) * amp / 255; }
          d[i + 3] = 255;
        }
        cx.putImageData(im, 0, 0);
      };
      const titre = (c, k, texte) => {
        const cx = c.getContext('2d'), u = c.width / 100;
        cx.fillStyle = '#ffffff'; cx.fillRect(u * 3, u * 2.5, u * 46, u * 5.2);
        cx.fillStyle = '#1a1a1a'; cx.font = '700 ' + (u * 2.6) + 'px Arial'; cx.textBaseline = 'middle';
        cx.fillText(texte + ' — page ' + k, u * 4, u * 5.1);
      };
      const dessiner = (p, k) => {
        const c = toile(p.px[0], p.px[1]), cx = c.getContext('2d'), W = c.width, H = c.height, u = W / 100;
        if (p.t === 'bruit') { bruit(c, p.amp || 150, false); titre(c, k, 'Planche lourde'); }
        else if (p.t === 'photo') {
          // Un « rendu » : ciel en degrade, volumes, vegetation, grain de photo
          const g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#6fa3d8'); g.addColorStop(0.55, '#dfe9f2'); g.addColorStop(0.56, '#b9a88c'); g.addColorStop(1, '#6d5f4a');
          cx.fillStyle = g; cx.fillRect(0, 0, W, H);
          for (let i = 0; i < 26; i++) {
            const x = alea() * W * 0.9, w = u * (6 + alea() * 16), h = u * (8 + alea() * 26), y = H * 0.56 - h + alea() * u * 6;
            cx.fillStyle = 'hsl(' + Math.round(20 + alea() * 30) + ',' + Math.round(10 + alea() * 25) + '%,' + Math.round(55 + alea() * 35) + '%)';
            cx.fillRect(x, y, w, h);
            cx.fillStyle = 'rgba(30,40,60,.55)';
            for (let a = 0; a < 5; a++) for (let e = 0; e < 6; e++) cx.fillRect(x + w * (0.08 + a * 0.18), y + h * (0.08 + e * 0.15), w * 0.11, h * 0.09);
          }
          for (let i = 0; i < 420; i++) { cx.fillStyle = 'hsla(' + Math.round(80 + alea() * 60) + ',45%,' + Math.round(20 + alea() * 30) + '%,.85)'; cx.beginPath(); cx.arc(alea() * W, H * (0.6 + alea() * 0.4), u * (0.5 + alea() * 2.2), 0, 7); cx.fill(); }
          bruit(c, 34, true);                      // grain
          titre(c, k, 'Projet — vue d ensemble');
        }
        else if (p.t === 'scan') {
          cx.fillStyle = '#f4f1ea'; cx.fillRect(0, 0, W, H);
          bruit(c, 26, true);                      // grain du papier
          cx.fillStyle = '#222'; cx.font = (u * 2.1) + 'px Times New Roman';
          for (let l = 0; l < 44; l++) { let x = u * 9; const y = u * (16 + l * 2.9); while (x < W - u * 12) { const w = u * (2 + alea() * 9); cx.fillRect(x, y, w, u * 0.5); x += w + u * 1.4; } }
          cx.font = '700 ' + (u * 3.2) + 'px Times New Roman'; cx.fillText('ATTESTATION N° ' + (1000 + k), u * 9, u * 9);
        }
        else {                                     // 'texte' : une page simple (plan, legende, texte)
          cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, W, H);
          cx.strokeStyle = '#222'; cx.lineWidth = Math.max(1, u * 0.12);
          for (let i = 0; i < 14; i++) cx.strokeRect(u * (6 + alea() * 50), u * (12 + alea() * 30), u * (6 + alea() * 24), u * (5 + alea() * 16));
          cx.fillStyle = '#333'; cx.font = (u * 1.5) + 'px Arial';
          for (let l = 0; l < 12; l++) cx.fillText('Niveau ' + l + ' — surface ' + Math.round(80 + alea() * 300) + ' m² — légende du plan, cotes et repères', u * 6, u * (52 + l * 1.6));
          titre(c, k, 'Plan et notice');
        }
        return c;
      };
      const enOctets = (c, q) => new Promise(r => c.toBlob(async bl => r(new Uint8Array(await bl.arrayBuffer())), 'image/jpeg', q));
      const f1 = spec.pages[0].format || spec.format;
      const opts = { orientation: f1[0] > f1[1] ? 'landscape' : 'portrait', unit: 'pt', format: [f1[0], f1[1]], compress: false };
      if (spec.mdp) opts.encryption = { userPassword: spec.mdp, ownerPassword: spec.mdp + 'x', userPermissions: ['print'] };
      const doc = new window.jspdf.jsPDF(opts);
      let petite = null;
      for (let k = 1; k <= spec.pages.length; k++) {
        const p = spec.pages[k - 1];
        const [lp, hp] = p.format || spec.format, paysage = lp > hp;
        if (k > 1) doc.addPage([lp, hp], paysage ? 'landscape' : 'portrait');
        if (p.t === 'memeimage') {
          if (!petite) petite = await enOctets(dessiner({ t: 'texte', px: [620, 877] }, 0), 0.7);
          doc.addImage(petite, 'JPEG', 0, 0, lp, hp, 'meme', 'FAST');
          doc.setFontSize(18); doc.text('Page ' + k, 40, 60);
        } else if (p.t === 'tuiles') {
          const col = 3, lig = Math.ceil(p.n / col), tw = lp / col, th = hp / lig;
          for (let i = 0; i < p.n; i++) {
            const c = dessiner({ t: i % 4 === 3 ? 'photo' : 'bruit', px: p.px, amp: p.amp }, i + 1);
            doc.addImage(await enOctets(c, p.q), 'JPEG', (i % col) * tw + 12, Math.floor(i / col) * th + 12, tw - 24, th - 24, 't' + i, 'FAST');
            c.width = 0;
          }
          doc.setFontSize(90); doc.text('PANNEAU A0 — CONCOURS', 80, 140);
        } else {
          const c = dessiner(p, k);
          doc.addImage(await enOctets(c, p.q), 'JPEG', 0, 0, lp, hp, 'i' + k, 'FAST');
          c.width = 0;
        }
      }
      const blob = doc.output('blob');
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom + '.pdf';
      document.body.appendChild(a); a.click();
      return { octets: blob.size, pages: spec.pages.length };
    }, [spec, nom]);
    const d = await telechargement;
    await d.saveAs(chemin);
    console.log(nom + '.pdf', (info.octets / 1048576).toFixed(1) + ' Mo', info.pages + ' p.', ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
