// Test hors-ligne du bulletin : calcul, confidentialité des notes, PDF.
// Lancer : node tests/bulletin.test.js
const Module = require('module');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../src');

const { computeBulletin, mention } = require(`${root}/utils/bulletinCalc.js`);

// ---------- Faux modèles (pas de MongoDB) ----------
const writes = [];
let stored = null; // le faux modèle « se souvient » des notes enregistrées
const chain = (v) => ({ select() { return this; }, lean() { return this; }, populate() { return this; }, sort() { return this; }, distinct: async () => v, then: (r) => r(v) });
const SEM = { _id: 'S1', nom: 'Semestre 1', numero: 1, actif: true, niveau: { nom: 'Licence 1', option: { nom: 'Tronc commun' } } };
const UE = [{ _id: 'U1', nom: 'MATHS', credits: 0 }, { _id: 'U2', nom: 'STAGE', credits: 3 }];
const ECU = [
  { _id: 'E1', matiere: 'U1', nom: 'Algèbre', credits: 2, poidsTD: 40, poidsDevoir: 60 },
  { _id: 'E2', matiere: 'U1', nom: 'Analyse', credits: 2, poidsTD: 40, poidsDevoir: 60 },
];
const fakes = {
  [`${root}/models/Option.js`]: { find: () => chain(['O_tc']), findById: () => chain({ master: false }) },
  [`${root}/models/Niveau.js`]: { find: () => chain(['N1']) },
  [`${root}/models/Semestre.js`]: {
    find: () => chain([{ _id: 'S1', numero: 1 }]),
    findById: () => chain(SEM),
  },
  [`${root}/models/Matiere.js`]: { find: () => chain(UE) },
  [`${root}/models/Ecu.js`]: { find: () => chain(ECU) },
  [`${root}/models/Faculte.js`]: { findById: () => chain({ nom: 'Faculté test', seuilValidation: 10 }) },
  [`${root}/models/Bulletin.js`]: {
    findOne: () => chain(stored ? { notes: stored } : null),
    findOneAndUpdate: async (filter, update) => { writes.push({ filter, update }); stored = update.$set.notes; return {}; },
  },
};
const origLoad = Module._load;
Module._load = function (request, parent) {
  let resolved = null; try { resolved = Module._resolveFilename(request, parent); } catch {}
  if (resolved && fakes[resolved]) return fakes[resolved];
  return origLoad.apply(this, arguments);
};
const B = require(`${root}/controllers/bulletinController.js`);
const mkRes = () => ({ status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, set() {}, send(b) { this.sent = b; return this; } });
const student = (o = {}) => ({ id: 'me', role: 'student', nom: 'Awa', createdAt: new Date('2026-01-01'), faculte: 'F1', option: 'O_tc', semestreActuel: 1, ...o });

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };

  // ---------- Calcul ----------
  const ues = [
    { nom: 'MATHS', items: [{ cle: 'ecu:E1', nom: 'Algèbre', credits: 2, poidsTD: 40, poidsDevoir: 60 }, { cle: 'ecu:E2', nom: 'Analyse', credits: 2, poidsTD: 40, poidsDevoir: 60 }] },
    { nom: 'STAGE', items: [{ cle: 'ue:U2', nom: 'STAGE', credits: 3, poidsTD: 40, poidsDevoir: 60 }] },
  ];
  let r = computeBulletin(ues, { 'ecu:E1': { td: 12, devoir: 8 }, 'ecu:E2': { td: 10, devoir: 14 }, 'ue:U2': { td: 15, devoir: 15 } }, 10);
  assert('ECU : 40 % TD + 60 % Devoir (12 et 8 → 9,6)', r.ues[0].items[0].moyenne === 9.6);
  assert('UE : moyenne pondérée par les crédits ((9,6×2 + 12,4×2)/4 = 11)', r.ues[0].moyenne === 11);
  assert('UE à 11 ≥ 10 → validée, 4 crédits (compensation)', r.ues[0].valide === true && r.ues[0].creditsValides === 4);
  assert('UE sans ECU : la ligne porte les notes (15) et valide 3 crédits', r.ues[1].moyenne === 15 && r.ues[1].creditsValides === 3);
  assert('Total 7 crédits, 7 validés, semestre complet', r.totalCredits === 7 && r.creditsValides === 7 && r.complet);
  assert('Moyenne du semestre = (11×4 + 15×3)/7 ≈ 12,71 → Assez bien', r.moyenneSemestre === 12.71 && r.mention === 'Assez bien');

  r = computeBulletin(ues, { 'ecu:E1': { td: 12, devoir: 8 }, 'ecu:E2': { td: 10, devoir: 14 }, 'ue:U2': { td: 15, devoir: 15 } }, 12);
  assert('Seuil de la faculté à 12 : MATHS (11) non validée → 0 crédit', r.ues[0].valide === false && r.ues[0].creditsValides === 0 && r.creditsValides === 3);

  r = computeBulletin(ues, { 'ecu:E1': { td: 12, devoir: null }, 'ue:U2': { td: 15, devoir: 15 } }, 10);
  assert('Note manquante : moyenne ECU, UE et semestre restent vides (rien n\'est deviné)', r.ues[0].items[0].moyenne === null && r.ues[0].moyenne === null && r.ues[0].valide === null && r.moyenneSemestre === null && r.mention === null && !r.complet);
  assert('Une UE complète est quand même calculée même si une autre est incomplète', r.ues[1].moyenne === 15 && r.creditsValides === 3);

  r = computeBulletin(ues, { 'ecu:E1': { td: 10, devoir: 10, poidsTD: 30, poidsDevoir: 70 }, 'ecu:E2': { td: 0, devoir: 20, poidsTD: 30, poidsDevoir: 70 } }, 10);
  assert('Pondération ajustée par l\'étudiant (30/70) : 0 et 20 → 14', r.ues[0].items[1].moyenne === 14 && r.ues[0].items[1].poidsTD === 30);
  assert('Mentions : 9,9 aucune ; 10 Passable ; 12 Assez bien ; 14 Bien ; 16 Très bien', mention(9.9, 10) === null && mention(10, 10) === 'Passable' && mention(12, 10) === 'Assez bien' && mention(14, 10) === 'Bien' && mention(16, 10) === 'Très bien');
  assert('Mention : en dessous d\'un seuil de faculté à 12, 11 → aucune', mention(11, 12) === null);

  // La copie utilisée par l'app doit rester identique
  const norm = (s) => s.replace(/module\.exports = \{[^}]*\};|export \{[^}]*\};/, '').trim();
  const a = fs.readFileSync(`${root}/utils/bulletinCalc.js`, 'utf8');
  const b = fs.readFileSync(path.resolve(__dirname, '../../frontend/src/utils/bulletinCalc.js'), 'utf8');
  assert('Le calcul de l\'app est identique à celui du serveur', norm(a) === norm(b));

  // ---------- Confidentialité et validation ----------
  let res = mkRes();
  await B.saveNotes({ user: student(), params: { id: 'a'.repeat(24) }, body: { user: 'autre-etudiant', notes: [{ cle: 'ecu:E1', td: 12, devoir: 8 }] } }, res);
  assert('saveNotes : écrit toujours pour la personne connectée, jamais pour un id du corps', res.code === 200 && writes[0].filter.user === 'me');
  assert('saveNotes : réponse avec résultats calculés', res.body.calc.ues[0].items[0].moyenne === 9.6);

  writes.length = 0; res = mkRes();
  await B.saveNotes({ user: student(), params: { id: 'a'.repeat(24) }, body: { notes: [{ cle: 'ecu:INCONNU', td: 12 }] } }, res);
  assert('saveNotes : ligne étrangère au semestre → 400, rien écrit', res.code === 400 && writes.length === 0);
  res = mkRes();
  await B.saveNotes({ user: student(), params: { id: 'a'.repeat(24) }, body: { notes: [{ cle: 'ecu:E1', td: 25, devoir: 3 }] } }, res);
  assert('saveNotes : note 25 refusée', res.code === 400 && writes.length === 0);
  res = mkRes();
  await B.saveNotes({ user: student(), params: { id: 'a'.repeat(24) }, body: { notes: [{ cle: 'ecu:E1', td: 10, devoir: 10, poidsTD: 50, poidsDevoir: 60 }] } }, res);
  assert('saveNotes : pondération ≠ 100 % refusée', res.code === 400 && writes.length === 0);
  res = mkRes();
  await B.saveNotes({ user: student(), params: { id: 'a'.repeat(24) }, body: { notes: [{ cle: 'ecu:E1', td: '12,5', devoir: '' }] } }, res);
  assert('saveNotes : virgule décimale acceptée, champ vide = pas de note', res.code === 200 && writes[0].update.$set.notes[0].td === 12.5 && writes[0].update.$set.notes[0].devoir === null);

  res = mkRes();
  await B.getBulletin({ user: student({ role: 'admin' }), params: { id: 'a'.repeat(24) } }, res);
  assert('Un admin n\'a aucun accès au bulletin (403)', res.code === 403);
  res = mkRes();
  await B.getBulletin({ user: student({ faculte: null, option: null, semestreActuel: null }), params: { id: 'a'.repeat(24) } }, res);
  assert('Sans parcours choisi → 403', res.code === 403);
  res = mkRes();
  await B.getBulletin({ user: student(), params: { id: 'pas-un-id' } }, res);
  assert('Identifiant invalide → 404', res.code === 404);

  // ---------- PDF ----------
  res = mkRes();
  await B.getPdf({ user: student(), params: { id: 'a'.repeat(24) } }, res);
  assert('PDF : renvoyé par le serveur, commence par %PDF', res.code === 200 && Buffer.isBuffer(res.sent) && res.sent.slice(0, 4).toString() === '%PDF');

  // PDF complet avec le vrai tableau du Semestre 1 (visuel)
  const { buildBulletinPdf } = require(`${root}/utils/bulletinPdf.js`);
  const d = require('../scripts/data-l1-tronc-commun');
  const s1 = d.semestres[0];
  const tableUes = s1.ues.map((u, i) => ({ nom: u.nom, items: u.ecus.map(([nom, credits], j) => ({ cle: `ecu:${i}-${j}`, nom, credits, poidsTD: 40, poidsDevoir: 60 })) }));
  const notes = {};
  tableUes.forEach((u, i) => u.items.forEach((it, j) => { notes[it.cle] = { td: 8 + ((i + j) % 9), devoir: 9 + ((i * 2 + j) % 9) }; }));
  const calc = computeBulletin(tableUes, notes, 10);
  const pdf = await buildBulletinPdf({ titre: 'Licence 1 Tronc commun', semestreNumero: 1, semestreNom: 'Semestre 1', etudiant: 'Awa Kouassi', faculte: 'Faculté des Sciences Agronomiques', calc, ues: tableUes });
  const out = process.env.PDF_OUT || '/tmp/bulletin-test.pdf';
  fs.writeFileSync(out, pdf);
  assert(`PDF du Semestre 1 complet généré (${pdf.length} octets) → ${out}`, pdf.length > 3000 && calc.totalCredits === 30);

  console.log(ok ? '\nTOUS LES TESTS PASSENT' : '\nÉCHECS');
  process.exit(ok ? 0 : 1);
})();
