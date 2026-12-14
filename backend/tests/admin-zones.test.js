// Test hors-ligne (sans MongoDB) des zones de travail des admins.
// Lancer : node tests/admin-zones.test.js
const Module = require('module');
const root = require('path').resolve(__dirname, '../src');

// Mini arborescence : F1 > O1 > N1 > S1 > (M1, M2) ; F1 > O1 > N2 > S2 > M3 ; F2 > O2 > N3 > S3 > M4
const T = {
  option: { O1: 'F1', O2: 'F2' },
  niveau: { N1: 'O1', N2: 'O1', N3: 'O2' },
  semestre: { S1: 'N1', S2: 'N2', S3: 'N3' },
  matiere: { M1: 'S1', M2: 'S1', M3: 'S2', M4: 'S3' },
};
const fakeModel = (table, parentField, exists) => ({
  find: (q) => ({ distinct: async () => Object.keys(table).filter((id) => (q[parentField].$in || []).includes(table[id])) }),
  exists: async (q) => (exists.includes(String(q._id)) ? { _id: q._id } : null),
});
const objectIds = { F1: 'a'.repeat(24), F2: 'b'.repeat(24) };
const fakes = {
  [`${root}/models/Faculte.js`]: { exists: async (q) => (Object.values(objectIds).includes(String(q._id)) ? {} : null), findById: async () => null },
  [`${root}/models/Option.js`]: fakeModel(T.option, 'faculte', []),
  [`${root}/models/Niveau.js`]: fakeModel(T.niveau, 'option', []),
  [`${root}/models/Semestre.js`]: fakeModel(T.semestre, 'niveau', []),
  [`${root}/models/Matiere.js`]: fakeModel(T.matiere, 'semestre', []),
  [`${root}/models/Question.js`]: {
    findById: async (id) => ({ _id: id, matiere: id === 'Q_M3' ? 'M3' : 'M1', deleteOne: async () => { seen.deleted = id; } }),
  },
};
const seen = {};
const origLoad = Module._load;
Module._load = function (request, parent) {
  let resolved = null; try { resolved = Module._resolveFilename(request, parent); } catch {}
  if (resolved && fakes[resolved]) return fakes[resolved];
  return origLoad.apply(this, arguments);
};

const Z = require(`${root}/utils/adminZones.js`);
const mkRes = () => ({ status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };
  const sorted = (s) => Array.from(s).sort().join(',');

  // Faculté F1 → tout F1
  let sets = await Z.expandZones([{ level: 'facultes', ref: 'F1' }]);
  assert('faculté F1 → semestres S1,S2', sorted(sets.semestreIds) === 'S1,S2');
  assert('faculté F1 → matières M1,M2,M3', sorted(sets.matiereIds) === 'M1,M2,M3');

  // Niveau N2 seul
  sets = await Z.expandZones([{ level: 'niveaux', ref: 'N2' }]);
  assert('niveau N2 → S2 / M3 seulement', sorted(sets.semestreIds) === 'S2' && sorted(sets.matiereIds) === 'M3');

  // Matière seule : droit sur la matière, PAS sur le semestre entier (pas de gestion de plans)
  sets = await Z.expandZones([{ level: 'matieres', ref: 'M2' }]);
  assert('matière M2 seule → matière oui, semestre non', sorted(sets.matiereIds) === 'M2' && sets.semestreIds.size === 0);

  // Aucune zone → rien
  sets = await Z.expandZones([]);
  assert('aucune zone → rien', sets.matiereIds.size === 0 && sets.semestreIds.size === 0);

  // Cumul de zones
  sets = await Z.expandZones([{ level: 'semestres', ref: 'S1' }, { level: 'matieres', ref: 'M4' }]);
  assert('S1 + M4 → M1,M2,M4', sorted(sets.matiereIds) === 'M1,M2,M4');

  // Requêtes : super-admin libre, admin restreint
  const sa = { user: { role: 'super-admin' } };
  assert('super-admin : canMatiere toujours vrai', (await Z.canMatiere(sa, 'M4')) === true);
  assert('super-admin : pas de filtre ajouté', (await Z.matiereFilterFor(sa)) === undefined);

  const adm = () => ({ user: { role: 'admin', adminZones: [{ level: 'semestres', ref: 'S1' }] } });
  assert('admin S1 : peut M1', (await Z.canMatiere(adm(), 'M1')) === true);
  assert('admin S1 : ne peut pas M3', (await Z.canMatiere(adm(), 'M3')) === false);
  assert('admin S1 : canSemestre S1 oui / S2 non', (await Z.canSemestre(adm(), 'S1')) && !(await Z.canSemestre(adm(), 'S2')));
  let f = await Z.matiereFilterFor(adm());
  assert('admin S1 : filtre $in = M1,M2', f.$in.slice().sort().join(',') === 'M1,M2');
  f = await Z.matiereFilterFor(adm(), 'M3');
  assert('admin S1 demande ?matiere=M3 → filtre vide', f.$in.length === 0);
  f = await Z.matiereFilterFor(adm(), 'M2');
  assert('admin S1 demande ?matiere=M2 → M2', f === 'M2');
  const noZone = { user: { role: 'admin', adminZones: [] } };
  f = await Z.semestreFilterFor(noZone);
  assert('admin sans zone → filtre vide (aucun accès)', f.$in.length === 0 && (await Z.canMatiere(noZone, 'M1')) === false);

  // normalizeZones
  let clean = await Z.normalizeZones([{ level: 'facultes', ref: objectIds.F1 }, { level: 'facultes', ref: objectIds.F1 }]);
  assert('normalizeZones dédoublonne', clean.length === 1);
  let err = null; try { await Z.normalizeZones([{ level: 'chapitres', ref: objectIds.F1 }]); } catch (e) { err = e; }
  assert('normalizeZones refuse un niveau inconnu', !!err);
  err = null; try { await Z.normalizeZones([{ level: 'facultes', ref: 'pas-un-id' }]); } catch (e) { err = e; }
  assert('normalizeZones refuse un id invalide', !!err);
  err = null; try { await Z.normalizeZones([{ level: 'facultes', ref: 'c'.repeat(24) }]); } catch (e) { err = e; }
  assert('normalizeZones refuse un nœud inexistant', !!err);

  // Contrôleur : deleteQuestion
  const { deleteQuestion } = require(`${root}/controllers/adminController.js`);
  let res = mkRes();
  await deleteQuestion({ ...adm(), params: { id: 'Q_M3' } }, res);
  assert('deleteQuestion hors zone → 403 et rien supprimé', res.code === 403 && seen.deleted === undefined);
  res = mkRes();
  await deleteQuestion({ ...adm(), params: { id: 'Q_M1' } }, res);
  assert('deleteQuestion dans la zone → supprimée', res.code === 200 && seen.deleted === 'Q_M1');

  console.log(ok ? '\nTOUS LES TESTS PASSENT' : '\nÉCHECS');
  process.exit(ok ? 0 : 1);
})();
