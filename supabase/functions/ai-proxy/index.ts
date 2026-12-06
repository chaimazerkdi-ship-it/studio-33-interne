// Relais vers Groq pour Samia (IA gratuite, 05/12/2026 — avant : OpenRouter,
// payant a chaque message).
//
// Seul un membre connecte de l'equipe peut l'utiliser : la session est relue
// aupres de Supabase Auth a chaque appel. Le serveur choisit le modele et
// plafonne la longueur de la reponse.
//
// Offre gratuite de Groq : chaque modele a sa propre limite par minute et par
// jour. Si un modele est sature (429), trop petit pour la demande (413) ou
// retire par Groq, on essaie le suivant de la liste. Une photo part vers un
// modele qui sait lire les images.
//
// La cle Groq n'est jamais dans le code : secret de la fonction `GROQ_KEY`
// s'il existe, sinon la ligne `groq` du coffre `s33_cles_internes` (table
// fermee a tous sauf au serveur ; choix de Chaima, 06/12/2026).
//
// GET ?verif=1 (sans session) : dit seulement si la cle est en place et
// quels modeles Groq propose (aucun secret, aucun message envoye).

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

// Cle Groq : secret de la fonction, sinon le coffre (gardee 10 minutes)
let _cle = { v: '', t: 0 };
async function cleGroq(): Promise<string> {
  const env = Deno.env.get('GROQ_KEY') ?? '';
  if (env) return env;
  if (_cle.v && Date.now() - _cle.t < 10 * 60 * 1000) return _cle.v;
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/s33_cles_internes?nom=eq.groq&select=valeur&limit=1`, {
      headers: { 'apikey': SERVICE_KEY, 'Authorization': `Bearer ${SERVICE_KEY}` },
    });
    if (r.ok) {
      const rows = await r.json();
      const v = Array.isArray(rows) && rows[0] && typeof rows[0].valeur === 'string' ? rows[0].valeur.trim() : '';
      _cle = { v, t: v ? Date.now() : 0 };
    }
  } catch (_) { /* pas de cle : Samia le dit */ }
  return _cle.v;
}

const URL_GROQ = 'https://api.groq.com/openai/v1';

// Dans l'ordre de preference. Modeles proposes par Groq le 06/12/2026
// (verifies par ?verif=1 et un essai en francais) ; chacun a sa limite
// gratuite (8 000 jetons par minute, 1 000 demandes par jour).
const MODELES_TEXTE = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
];
const MODELES_IMAGE = [
  'qwen/qwen3.8-27b',
];

const JETONS_MAX = 3000;
const TAILLE_MAX = 15 * 1024 * 1024;   // une photo envoyee a Samia passe, pas plus

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function connectee(req: Request) {
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jeton || jeton === ANON_KEY) return false;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { 'apikey': ANON_KEY, 'Authorization': `Bearer ${jeton}` },
  });
  return r.ok;
}

// Un message contient-il une image ?
function avecImage(messages: unknown[]): boolean {
  return messages.some((m) => {
    const c = (m as { content?: unknown })?.content;
    return Array.isArray(c) && c.some((p) => (p as { type?: string })?.type === 'image_url');
  });
}

// Seuls role + content passent (texte, ou texte + image_url)
function nettoyer(messages: unknown[]) {
  const roles = new Set(['system', 'user', 'assistant']);
  return messages
    .filter((m) => m && typeof m === 'object' && roles.has(String((m as { role?: string }).role)))
    .map((m) => {
      const { role, content } = m as { role: string; content: unknown };
      if (typeof content === 'string') return { role, content };
      if (Array.isArray(content)) {
        const parts = content
          .map((p) => {
            const q = p as { type?: string; text?: unknown; image_url?: { url?: unknown } };
            if (q?.type === 'text') return { type: 'text', text: String(q.text ?? '') };
            if (q?.type === 'image_url' && typeof q.image_url?.url === 'string') {
              return { type: 'image_url', image_url: { url: q.image_url.url } };
            }
            return null;
          })
          .filter(Boolean);
        return { role, content: parts };
      }
      return { role, content: String(content ?? '') };
    });
}

// Faut-il essayer le modele suivant apres cette reponse ?
// 401 / 403 : la cle elle-meme est refusee, inutile d'insister.
function essayerSuivant(status: number) {
  return status !== 401 && status !== 403;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  // Verification de la cle (pour l'equipe technique)
  if (req.method === 'GET') {
    if (new URL(req.url).searchParams.get('verif') !== '1') return json({ error: 'Méthode refusée' }, 405);
    const GROQ_KEY = await cleGroq();
    if (!GROQ_KEY) return json({ cle: false });
    try {
      const r = await fetch(`${URL_GROQ}/models`, { headers: { 'Authorization': `Bearer ${GROQ_KEY}` } });
      if (!r.ok) return json({ cle: true, acceptee: false, status: r.status });
      const d = await r.json();
      const dispo = new Set((d?.data || []).map((m: { id: string }) => m.id));
      return json({
        cle: true, acceptee: true,
        texte: MODELES_TEXTE.filter((m) => dispo.has(m)),
        image: MODELES_IMAGE.filter((m) => dispo.has(m)),
        tous: [...dispo].sort(),
      });
    } catch (_) {
      return json({ cle: true, acceptee: false, status: 0 });
    }
  }

  if (req.method !== 'POST') return json({ error: 'Méthode refusée' }, 405);

  // 401 : l'app renouvelle alors la session et reessaie une fois
  if (!(await connectee(req))) return json({ error: 'Session expirée. Reconnectez-vous.' }, 401);
  const GROQ_KEY = await cleGroq();
  if (!GROQ_KEY) return json({ error: 'Samia n\'est pas encore branchée (clé Groq à ajouter dans Supabase).' }, 503);

  try {
    const texte = await req.text();
    if (texte.length > TAILLE_MAX) return json({ error: 'Message trop volumineux' }, 413);
    const body = JSON.parse(texte);
    if (!Array.isArray(body.messages) || !body.messages.length) {
      return json({ error: 'messages requis' }, 400);
    }

    const messages = nettoyer(body.messages);
    const modeles = avecImage(messages) ? MODELES_IMAGE : MODELES_TEXTE;
    const demande = parseInt(body.max_tokens, 10) || 2000;
    const jetons = Math.min(Math.max(demande, 1), JETONS_MAX);
    const stream = body.stream === true;

    let dernier = { status: 502, details: '' };
    for (const modele of modeles) {
      const appel: Record<string, unknown> = { model: modele, messages, max_tokens: jetons, stream };
      if (typeof body.temperature === 'number') {
        appel.temperature = Math.min(Math.max(body.temperature, 0), 1);
      }
      // Modeles qui reflechissent avant de repondre : reflexion courte
      if (modele.startsWith('openai/gpt-oss')) appel.reasoning_effort = 'low';

      const response = await fetch(`${URL_GROQ}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_KEY}` },
        body: JSON.stringify(appel),
      });

      if (response.ok) {
        return new Response(response.body, {
          status: 200,
          headers: {
            ...corsHeaders,
            'Content-Type': response.headers.get('Content-Type') || 'application/json',
            'X-Samia-Modele': modele,
          },
        });
      }
      const details = await response.text().catch(() => '');
      dernier = { status: response.status, details: details.slice(0, 200) };
      console.error('groq', modele, response.status, details.slice(0, 200));
      if (!essayerSuivant(response.status)) break;
    }

    if (dernier.status === 401 || dernier.status === 403) {
      return json({ error: 'La clé Groq est refusée. Il faut la recréer dans Groq puis dans Supabase.' }, 502);
    }
    if (dernier.status === 413 && modeles === MODELES_IMAGE) {
      return json({ error: 'Photo trop lourde pour Samia. Essayez avec une photo plus petite.' }, 413);
    }
    if (dernier.status === 429 || dernier.status === 413) {
      return json({ error: 'Samia est très demandée en ce moment (limite gratuite). Réessayez dans une minute.' }, 429);
    }
    return json({ error: `Samia ne répond pas (${dernier.status}). Réessayez dans un instant.`, details: dernier.details }, 502);
  } catch (error) {
    return json({ error: String((error as Error).message || error) }, 500);
  }
});
