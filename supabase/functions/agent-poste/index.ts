// Agent des postes de travail (Windows) : reception de ce que les postes
// transmettent, et gestion des postes par l'admin.
//
// Deux sortes d'appelants, jamais melanges :
//  - un POSTE : il se presente avec son jeton (en-tete X-Poste-Jeton), recu
//    une seule fois en echange d'un code d'installation a usage unique. La
//    base ne garde que l'empreinte du jeton et du code.
//  - l'ADMIN connectee (app_metadata.s33_role = 'admin') : elle cree un code
//    pour une personne, regle un poste, le retire.
// Les tables `postes`, `poste_activite`, `poste_fichiers`... ne sont ecrites
// que d'ici (cle serveur) : aucune session ne peut y inscrire une activite.
//
// Deployee sans verification de JWT (les postes n'ont pas de session).

import {
  associerProjet, empreinte, genererCode, genererJeton, nettoyerReglages,
  validerActivite, validerFichier, type LigneFichier,
} from './logique.ts';

const URL_SB = Deno.env.get('SUPABASE_URL') ?? '';
const CLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-poste-jeton',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const H = { 'apikey': CLE, 'Authorization': 'Bearer ' + CLE, 'Content-Type': 'application/json' };

async function sb(chemin: string, methode = 'GET', corps?: unknown, prefer = '') {
  const r = await fetch(URL_SB + '/rest/v1/' + chemin, {
    method: methode,
    headers: prefer ? { ...H, 'Prefer': prefer } : H,
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(chemin.split('?')[0] + ' : ' + r.status + ' ' + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}

async function adminConnectee(req: Request): Promise<{ id: string; nom: string } | null> {
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jeton || jeton === ANON || jeton === CLE) return null;
  const r = await fetch(URL_SB + '/auth/v1/user', { headers: { 'apikey': ANON, 'Authorization': 'Bearer ' + jeton } });
  if (!r.ok) return null;
  const u = await r.json();
  if ((u.app_metadata || {}).s33_role !== 'admin') return null;
  return { id: String(u.id), nom: String((u.user_metadata || {}).display_name || u.email || '') };
}

async function posteDuJeton(req: Request) {
  const jeton = req.headers.get('X-Poste-Jeton') || '';
  if (!/^[0-9a-f]{64}$/.test(jeton)) return null;
  const l = await sb('postes?jeton_hash=eq.' + (await empreinte(jeton)) +
    '&retire_le=is.null&select=id,user_id,reglages');
  return l.length === 1 ? l[0] : null;
}

async function posteDuCode(code: unknown) {
  const c = String(code || '').toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(c)) return null;
  const l = await sb('postes?code_hash=eq.' + (await empreinte(c)) +
    '&retire_le=is.null&jeton_hash=is.null&code_expire=gt.' + new Date().toISOString() +
    '&select=id,user_id,user_name');
  return l.length === 1 ? l[0] : null;
}

async function recevoir(poste: { id: string; user_id: string }, evts: any[]) {
  const recus: string[] = [];
  const activites = new Map<string, Record<string, unknown>>();
  const fichiers = new Map<string, { l: LigneFichier; evt: string }[]>();

  for (const e of evts) {
    const id = String(e?.id || '');
    if (!/^[0-9a-f]{32}$/.test(id)) continue;
    recus.push(id);     // un evenement invalide est acquitte aussi : il ne doit pas bloquer la file du poste
    if (e.type === 'activite') {
      const a = validerActivite(e.activite);
      if (a) activites.set(a.debut + '|' + a.logiciel + '|' + a.fichier, a);
    } else if (e.type === 'fichier') {
      const f = validerFichier(e.fichier);
      if (f) fichiers.set(f.chemin, [...(fichiers.get(f.chemin) || []), { l: f, evt: id }]);
    }
  }

  let projets: any[] = [], regles: any[] = [], connus: any[] = [];
  if (activites.size || fichiers.size) {
    [projets, regles, connus] = await Promise.all([
      sb('projects?deleted_at=is.null&select=id,name'),
      sb('poste_dossiers?select=motif,project_id&or=(poste_id.is.null,poste_id.eq.' + poste.id + ')'),
      sb('poste_fichiers?poste_id=eq.' + poste.id + '&project_id=not.is.null&supprime_le=is.null&select=nom,project_id&limit=5000'),
    ]);
  }

  if (fichiers.size) {
    const lignes = [...fichiers.values()].map((v) => {
      const f = v[v.length - 1].l;
      return {
        poste_id: poste.id, user_id: poste.user_id, chemin: f.chemin, nom: f.nom, ext: f.ext,
        taille: f.taille, modifie_le: f.modifie_le, empreinte: f.empreinte,
        project_id: associerProjet(f.chemin, projets, regles),
        supprime_le: f.action === 'supprime' ? f.modifie_le : null,
        vu_le: new Date().toISOString(),
      };
    });
    const ecrits = await sb('poste_fichiers?on_conflict=poste_id,chemin&select=id,chemin,nom,project_id',
      'POST', lignes, 'resolution=merge-duplicates,return=representation');
    const idDe = new Map<string, number>(ecrits.map((x: any) => [x.chemin, x.id]));
    for (const x of ecrits) if (x.project_id) connus.push({ nom: x.nom, project_id: x.project_id });
    const versions = [];
    for (const [chemin, v] of fichiers) {
      for (const { l, evt } of v) {
        versions.push({
          fichier_id: idDe.get(chemin), evt_id: evt, action: l.action, taille: l.taille,
          modifie_le: l.modifie_le, empreinte: l.empreinte,
        });
      }
    }
    await sb('poste_fichiers_versions?on_conflict=evt_id', 'POST', versions, 'resolution=ignore-duplicates,return=minimal');
  }

  if (activites.size) {
    // Le titre d'une fenetre ne donne que le nom du fichier : on retrouve son
    // projet par les fichiers deja connus de ce poste, sinon par le nom.
    const parNom = new Map<string, number | null>();
    for (const c of connus) {
      const k = String(c.nom).toLowerCase();
      parNom.set(k, parNom.has(k) && parNom.get(k) !== c.project_id ? null : c.project_id);
    }
    const lignes = [...activites.values()].map((a: any) => {
      const k = String(a.fichier).toLowerCase();
      const pid = a.fichier ? (parNom.get(k) ?? parNom.get(k.replace(/\.[a-z0-9]+$/, '')) ?? associerProjet(a.fichier, projets)) : null;
      return { ...a, poste_id: poste.id, user_id: poste.user_id, project_id: pid };
    });
    await sb('poste_activite?on_conflict=poste_id,debut,logiciel,fichier', 'POST', lignes,
      'resolution=merge-duplicates,return=minimal');
  }

  await sb('postes?id=eq.' + poste.id, 'PATCH', { dernier_contact: new Date().toISOString() }, 'return=minimal');
  return recus;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Méthode refusée' }, 405);
  let c: any;
  try {
    const t = await req.text();
    if (t.length > 2 * 1024 * 1024) return json({ error: 'Envoi trop volumineux' }, 413);
    c = JSON.parse(t);
  } catch (_) {
    return json({ error: 'Demande illisible' }, 400);
  }

  try {
    switch (c.action) {
      // ── Poste, avant installation ──────────────────────────────────────
      case 'verifier': {
        const p = await posteDuCode(c.code);
        return p ? json({ nom: p.user_name }) : json({ error: 'code inconnu, déjà utilisé ou expiré' }, 404);
      }
      case 'enroler': {
        const p = await posteDuCode(c.code);
        if (!p) return json({ error: 'code inconnu, déjà utilisé ou expiré' }, 404);
        const jeton = genererJeton();
        // Le filtre jeton_hash=is.null rend le code a usage unique, meme si deux postes l'essaient en meme temps
        const maj = await sb('postes?id=eq.' + p.id + '&jeton_hash=is.null', 'PATCH', {
          jeton_hash: await empreinte(jeton), code_hash: null, code_expire: null,
          machine: String(c.machine || '').slice(0, 80), version: String(c.version || '').slice(0, 20),
          installe_le: new Date().toISOString(), dernier_contact: new Date().toISOString(),
        }, 'return=representation');
        if (!maj || maj.length !== 1) return json({ error: 'code déjà utilisé' }, 409);
        return json({ jeton });
      }

      // ── Poste installe ─────────────────────────────────────────────────
      case 'battement': {
        const p = await posteDuJeton(req);
        if (!p) return json({ error: 'poste inconnu' }, 401);
        await sb('postes?id=eq.' + p.id, 'PATCH', {
          dernier_contact: new Date().toISOString(),
          version: String(c.version || '').slice(0, 20),
          etat: {
            en_attente: Math.floor(Number(c.etat?.en_attente)) || 0,
            perdus: Math.floor(Number(c.etat?.perdus)) || 0,
            erreurs_lecture: Math.floor(Number(c.etat?.erreurs_lecture)) || 0,
            fichiers_suivis: Math.floor(Number(c.etat?.fichiers_suivis)) || 0,
            derniere_erreur: String(c.etat?.derniere_erreur || '').slice(0, 300),
          },
        }, 'return=minimal');
        return json({ reglages: nettoyerReglages(p.reglages) });
      }
      case 'evenements': {
        const p = await posteDuJeton(req);
        if (!p) return json({ error: 'poste inconnu' }, 401);
        if (!Array.isArray(c.evenements) || c.evenements.length > 500) return json({ error: 'lot refusé' }, 400);
        return json({ recus: await recevoir(p, c.evenements) });
      }

      // ── Admin ──────────────────────────────────────────────────────────
      case 'creer_code': {
        const a = await adminConnectee(req);
        if (!a) return json({ error: 'Réservé à l’admin' }, 403);
        const m = await sb('team_members?user_id=eq.' + encodeURIComponent(String(c.user_id || '')) +
          '&active=is.true&select=user_id,display_name');
        if (m.length !== 1) return json({ error: 'Personne introuvable' }, 404);
        const code = genererCode();
        const l = await sb('postes', 'POST', {
          user_id: m[0].user_id, user_name: m[0].display_name, code_hash: await empreinte(code),
          code_expire: new Date(Date.now() + 48 * 3600 * 1000).toISOString(), created_by: a.id,
        }, 'return=representation');
        return json({ code, poste_id: l[0].id, expire: l[0].code_expire });
      }
      case 'regler': {
        if (!(await adminConnectee(req))) return json({ error: 'Réservé à l’admin' }, 403);
        if (!/^[0-9a-f-]{36}$/.test(String(c.poste_id))) return json({ error: 'poste inconnu' }, 400);
        await sb('postes?id=eq.' + c.poste_id, 'PATCH', { reglages: nettoyerReglages(c.reglages) }, 'return=minimal');
        return json({ ok: true });
      }
      case 'retirer': {
        if (!(await adminConnectee(req))) return json({ error: 'Réservé à l’admin' }, 403);
        if (!/^[0-9a-f-]{36}$/.test(String(c.poste_id))) return json({ error: 'poste inconnu' }, 400);
        // Le poste n'est plus reconnu : son agent s'arrete au prochain envoi. L'historique reste.
        await sb('postes?id=eq.' + c.poste_id, 'PATCH',
          { retire_le: new Date().toISOString(), jeton_hash: null, code_hash: null }, 'return=minimal');
        return json({ ok: true });
      }
      default:
        return json({ error: 'action inconnue' }, 400);
    }
  } catch (e) {
    console.error('agent-poste', c?.action, e);
    return json({ error: 'Erreur du serveur' }, 500);
  }
});
