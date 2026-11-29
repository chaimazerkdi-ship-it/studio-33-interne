import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  associerProjet, empreinte, genererCode, genererJeton, nettoyerReglages,
  validerActivite, validerFichier,
} from './logique.ts';

const projets = [
  { id: 1, name: 'Villa Tamraght' },
  { id: 2, name: 'Villa Tamraght 2' },
  { id: 3, name: 'Riad' },
  { id: 4, name: 'Immeuble Hay Salam' },
  { id: 5, name: 'R+2' },
  { id: 6, name: 'Clinique Aït Melloul' },
  { id: 7, name: 'Clinique Ait-Melloul' },
];

test('projet retrouvé par son nom dans le chemin', () => {
  assert.equal(associerProjet('D:\\Projets\\Villa Tamraght\\EXE\\Plan RDC.dwg', projets), 1);
  assert.equal(associerProjet('D:\\Projets\\VILLA_TAMRAGHT_2\\plan.pln', projets), 2);
  assert.equal(associerProjet('C:\\Users\\Zineb\\Desktop\\immeuble-hay-salam-facade.pdf', projets), 4);
  assert.equal(associerProjet('Riad.skp', projets), 3);
});

test('pas de faux rattachement', () => {
  assert.equal(associerProjet('D:\\Divers\\Riadh notes.pdf', projets), null, 'mot partiel');
  assert.equal(associerProjet('D:\\Divers\\facade R+2.dwg', projets), null, 'nom trop court');
  assert.equal(associerProjet('D:\\Divers\\sans rapport.pln', projets), null);
  assert.equal(associerProjet('D:\\Clinique Ait Melloul\\plan.pln', projets), null, 'deux projets possibles');
});

test('un dossier rattaché à la main passe avant le nom', () => {
  const regles = [{ motif: 'D:\\Zineb\\2026-014', project_id: 4 }, { motif: 'D:\\Zineb', project_id: 3 }];
  assert.equal(associerProjet('D:\\Zineb\\2026-014\\Villa Tamraght.pln', projets, regles), 4);
  assert.equal(associerProjet('d:/zineb/autre/x.dwg', projets, regles), 3);
  assert.equal(associerProjet('D:\\Zineb2\\x.dwg', projets, regles), null);
});

test('activité : bornes', () => {
  const m = Date.parse('2026-11-30T10:07:00Z');
  const ok = { debut: '2026-11-30T10:00:00Z', logiciel: 'Archicad', fichier: 'Villa.pln', actif_s: 240, inactif_s: 60 };
  assert.deepEqual(validerActivite(ok, m), { ...ok, debut: '2026-11-30T10:00:00.000Z' });
  assert.equal(validerActivite({ ...ok, actif_s: 4000 }, m), null, 'plus de 5 minutes dans une tranche');
  assert.equal(validerActivite({ ...ok, actif_s: -5 }, m), null);
  assert.equal(validerActivite({ ...ok, debut: '2026-11-30T10:02:00Z' }, m), null, 'pas sur 5 minutes');
  assert.equal(validerActivite({ ...ok, debut: '2026-12-25T10:00:00Z' }, m), null, 'futur');
  assert.equal(validerActivite({ ...ok, debut: '2026-01-01T10:00:00Z' }, m), null, 'trop ancien');
  assert.equal(validerActivite({ ...ok, logiciel: 'autre', fichier: 'page perso' }, m)?.fichier, '',
    'jamais de nom pour un programme hors liste');
  assert.equal(validerActivite(null, m), null);
});

test('fichier : bornes', () => {
  const f = validerFichier({
    action: 'modifie', chemin: 'D:\\Projets\\Villa\\Plan RDC.DWG', taille: 1200,
    modifie_le: '2026-11-30T10:00:00Z', empreinte: 'A'.repeat(64),
  });
  assert.equal(f?.nom, 'Plan RDC.DWG');
  assert.equal(f?.ext, 'dwg');
  assert.equal(f?.empreinte, 'a'.repeat(64));
  assert.equal(validerFichier({ action: 'efface', chemin: 'D:\\a.dwg', modifie_le: '2026-11-30T10:00:00Z' }), null);
  assert.equal(validerFichier({ action: 'cree', chemin: 'D:\\dossier\\', modifie_le: '2026-11-30T10:00:00Z' }), null);
  assert.equal(validerFichier({ action: 'cree', chemin: 'D:\\a.dwg', modifie_le: 'hier' }), null);
  assert.equal(validerFichier({ action: 'cree', chemin: 'D:\\a.dwg', modifie_le: '2026-11-30T10:00:00Z', empreinte: 'xyz' })?.empreinte, null);
});

test('codes et jetons', async () => {
  const codes = new Set(Array.from({ length: 200 }, genererCode));
  assert.equal(codes.size, 200);
  for (const c of codes) assert.match(c, /^[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.match(genererJeton(), /^[0-9a-f]{64}$/);
  assert.equal(await empreinte('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('réglages : seuls les champs connus passent', () => {
  assert.deepEqual(nettoyerReglages({ dossiers: ['D:\\Projets', ''], pause: true, url: 'http://ailleurs' }),
    { dossiers: ['D:\\Projets'], pause: true });
  assert.deepEqual(nettoyerReglages(null), {});
});
