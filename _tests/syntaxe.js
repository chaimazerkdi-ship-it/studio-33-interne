// Syntaxe de chaque bloc <script> des pages du depot, et des fichiers .js.
// Usage : node _tests/syntaxe.js [fichier ...]   (sans argument : tout le depot)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const RACINE = path.resolve(__dirname, '..');

function fichiers(dir, out) {
  for (const n of fs.readdirSync(dir)) {
    if (n.startsWith('.') || n.startsWith('_') || n === 'node_modules' || n === 'supabase') continue;
    const p = path.join(dir, n), s = fs.statSync(p);
    if (s.isDirectory()) fichiers(p, out);
    else if (/\.(html|js)$/.test(n)) out.push(p);
  }
  return out;
}

let erreurs = 0;
const liste = process.argv.length > 2 ? process.argv.slice(2).map(f => path.resolve(f)) : fichiers(RACINE, []);
for (const f of liste) {
  const nom = path.relative(RACINE, f) || f;
  const t = fs.readFileSync(f, 'utf8');
  if (f.endsWith('.js')) {
    try { new vm.Script(t, { filename: nom }); console.log(nom + ' : ok'); }
    catch (e) { erreurs++; console.log(nom + ' : ERREUR ' + e.message); }
    continue;
  }
  // Blocs <script> sans src ; les donnees (JSON, modeles) ne sont pas du code
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let x, n = 0, ko = 0;
  while ((x = re.exec(t))) {
    const attrs = x[1] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1] || '';
    if (type && !/^(text\/javascript|application\/javascript|module)$/i.test(type)) continue;
    n++;
    const ligne = t.slice(0, x.index).split('\n').length;
    try {
      if (/^module$/i.test(type)) new vm.SourceTextModule(x[2], { identifier: nom + ':' + ligne });
      else new vm.Script(x[2], { filename: nom + ':' + ligne });
    } catch (e) {
      // vm.SourceTextModule n'existe que sous un drapeau : un module se controle comme un script simple
      if (/SourceTextModule is not a constructor/.test(e.message)) { try { new vm.Script(x[2]); continue; } catch (e2) { e = e2; } }
      ko++; erreurs++;
      console.log('  ' + nom + ' — bloc commençant ligne ' + ligne + ' : ' + e.message);
    }
  }
  console.log(nom + ' : ' + n + ' blocs, ' + ko + ' erreur(s)');
}
process.exit(erreurs ? 1 : 0);
