// Tour rapide de l'app : chaque page du menu s'ouvre sans erreur JavaScript,
// pour l'admin, une collaboratrice et un compte a acces limite (stagiaire).
// Serveur simule (lib.js). Usage : node _tests/smoke.js
const { monde, ouvrir, navigateur, verif } = require('./lib.js');
const { v, bilan } = verif();

(async () => {
  const b = await navigateur();
  const cas = [['admin', { width: 1280, height: 800 }], ['admin', { width: 390, height: 844 }], ['zineb', { width: 1280, height: 800 }], ['stage', { width: 390, height: 844 }]];
  for (const [qui, vp] of cas) {
    const nom = qui + ' ' + vp.width + ' px';
    const m = monde(qui);
    const { ctx, page, erreurs } = await ouvrir(b, m, { vp });
    const connu = await page.evaluate(() => (typeof currentUser !== 'undefined' && currentUser ? currentUser.name : null));
    v(nom + ' : connexion', !!connu, connu);
    const version = await page.evaluate(() => (typeof S33_BUILD === 'string' ? S33_BUILD : null));
    v(nom + ' : version lisible, sans apostrophe', !!version && version.indexOf("'") < 0, version);
    // Les pages du menu, telles que l'app les declare
    const pages = await page.evaluate(() => Array.from(new Set(Array.from(document.querySelectorAll('[id^="nav-"]')).map(e => e.id.replace(/^nav-/, '')).filter(p => document.getElementById('page-' + p)))));
    v(nom + ' : le menu a des pages', pages.length >= 8, pages.length);
    const vues = [];
    for (const p of pages) {
      const avant = erreurs.length;
      const r = await page.evaluate(async pg => {
        try { navigate(pg); } catch (e) { return { jete: String(e.message || e) }; }
        await new Promise(x => setTimeout(x, 350));
        const a = document.querySelector('.page.active');
        return { active: a ? a.id : null, texte: a ? a.innerText.trim().length : 0 };
      }, p);
      vues.push(p + '→' + (r.active || r.jete));
      v(nom + ' : page « ' + p + ' » s’ouvre sans erreur', !r.jete && erreurs.length === avant && !!r.active && r.texte > 0, [r, erreurs.slice(avant)]);
    }
    // La fiche d'un projet
    const avant = erreurs.length;
    const fiche = await page.evaluate(async () => { openProjectDetail(201); await new Promise(x => setTimeout(x, 500)); const a = document.querySelector('.page.active'); return { active: a ? a.id : null, dossiers: document.querySelectorAll('.s33-folder-tile').length }; });
    if (qui !== 'stage') v(nom + ' : fiche d’un projet, avec ses dossiers', fiche.active === 'page-project-detail' && fiche.dossiers >= 5 && erreurs.length === avant, [fiche, erreurs.slice(avant)]);
    else v(nom + ' : accès limité, pas de fiche projet', fiche.active !== 'page-project-detail' && erreurs.length === avant, fiche);
    v(nom + ' : aucune erreur JavaScript au total', erreurs.length === 0, erreurs.slice(0, 5));
    v(nom + ' : console sans erreur', !(m.consoles || []).length, (m.consoles || []).slice(0, 5));
    console.log('· ' + nom + ' : ' + pages.length + ' pages');
    await ctx.close();
  }
  await b.close();
  process.exit(bilan() ? 1 : 0);
})().catch(e => { console.error('ECHEC', e); process.exit(1); });
