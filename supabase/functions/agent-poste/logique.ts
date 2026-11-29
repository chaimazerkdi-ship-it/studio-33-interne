// Regles de l'agent des postes, sans reseau ni base : testees a part
// (`node --test supabase/functions/agent-poste/`).

export type Projet = { id: number; name: string };
export type Regle = { motif: string; project_id: number };

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // sans I, L, O, 0, 1

export function genererCode(): string {
  const o = new Uint8Array(8);
  crypto.getRandomValues(o);
  let c = '';
  for (const x of o) c += ALPHABET[x % ALPHABET.length];
  return c;
}

export function genererJeton(): string {
  const o = new Uint8Array(32);
  crypto.getRandomValues(o);
  return Array.from(o, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function empreinte(texte: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(h), (x) => x.toString(16).padStart(2, '0')).join('');
}

// minuscules, sans accents, tout ce qui n'est ni lettre ni chiffre devient un espace
export function normaliser(s: string): string {
  return ' ' + String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
}

// A quel projet appartient ce fichier ? D'abord les dossiers rattaches a la
// main par le cabinet, puis le nom du projet retrouve en entier dans le
// chemin. Deux projets possibles : on ne choisit pas (null), le cabinet
// tranchera. Les noms trop courts ne comptent pas.
export function associerProjet(chemin: string, projets: Projet[], regles: Regle[] = []): number | null {
  const brut = String(chemin || '').toLowerCase().replace(/\//g, '\\');
  let mieux: Regle | null = null;
  for (const r of regles) {
    const m = String(r.motif || '').toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '');
    if (m.length < 3) continue;
    if ((brut === m || brut.startsWith(m + '\\')) && (!mieux || m.length > mieux.motif.length)) {
      mieux = { motif: m, project_id: r.project_id };
    }
  }
  if (mieux) return mieux.project_id;

  const n = normaliser(chemin);
  let long = 0;
  let trouve: number | null = null;
  let douteux = false;
  for (const p of projets) {
    const nom = normaliser(p.name);
    if (nom.trim().length < 4 || !n.includes(nom)) continue;
    if (nom.length > long) { long = nom.length; trouve = p.id; douteux = false; }
    else if (nom.length === long && p.id !== trouve) douteux = true;
  }
  return douteux ? null : trouve;
}

function texte(v: unknown, max: number): string {
  return String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

export type LigneActivite = {
  debut: string; logiciel: string; fichier: string; actif_s: number; inactif_s: number;
};

// Une tranche de 5 minutes : jamais plus de 5 minutes dedans, pas dans le
// futur, pas plus vieille que 60 jours (poste reste longtemps sans Internet).
export function validerActivite(a: any, maintenant = Date.now()): LigneActivite | null {
  if (!a || typeof a !== 'object') return null;
  const t = Date.parse(a.debut);
  if (!Number.isFinite(t) || t > maintenant + 10 * 60000 || t < maintenant - 60 * 86400000) return null;
  if (t % 300000 !== 0) return null;
  const actif = Math.floor(Number(a.actif_s)), inactif = Math.floor(Number(a.inactif_s));
  if (!(actif >= 0) || !(inactif >= 0) || actif + inactif === 0 || actif + inactif > 330) return null;
  const logiciel = texte(a.logiciel, 40);
  if (!logiciel) return null;
  return {
    debut: new Date(t).toISOString(), logiciel,
    fichier: logiciel === 'autre' ? '' : texte(a.fichier, 180),
    actif_s: actif, inactif_s: inactif,
  };
}

export type LigneFichier = {
  action: 'inventaire' | 'cree' | 'modifie' | 'supprime';
  chemin: string; nom: string; ext: string; taille: number; modifie_le: string; empreinte: string | null;
};

const ACTIONS = ['inventaire', 'cree', 'modifie', 'supprime'];

export function validerFichier(f: any): LigneFichier | null {
  if (!f || typeof f !== 'object' || !ACTIONS.includes(f.action)) return null;
  const chemin = texte(f.chemin, 500);
  if (chemin.length < 3) return null;
  const nom = chemin.split(/[\\/]/).pop() || '';
  const point = nom.lastIndexOf('.');
  if (!nom || point < 1) return null;
  const t = Date.parse(f.modifie_le);
  if (!Number.isFinite(t)) return null;
  const taille = Math.floor(Number(f.taille));
  const e = String(f.empreinte || '').toLowerCase();
  return {
    action: f.action, chemin, nom, ext: nom.slice(point + 1).toLowerCase().slice(0, 12),
    taille: taille >= 0 ? taille : 0, modifie_le: new Date(t).toISOString(),
    empreinte: /^[0-9a-f]{64}$/.test(e) ? e : null,
  };
}

// Reglages qu'un poste accepte ; tout le reste est ignore.
export function nettoyerReglages(r: any) {
  const liste = (v: unknown, max: number, long: number) =>
    Array.isArray(v) ? v.map((x) => texte(x, long)).filter(Boolean).slice(0, max) : [];
  const res: Record<string, unknown> = {};
  const d = liste(r?.dossiers, 20, 260);
  if (d.length) res.dossiers = d;
  if (r?.pause === true) res.pause = true;
  return res;
}
