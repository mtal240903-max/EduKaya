// Test hors-ligne des règles d'accès selon le parcours (faculté / option / semestre).
// Lancer : node tests/academic-access.test.js
const Module = require('module');
const root = require('path').resolve(__dirname, '../src');

const OPTIONS = { O_zoo: { faculte: 'F1', tc: false }, O_tc: { faculte: 'F1', tc: true }, O_other: { faculte: 'F1', tc: false }, O_f2: { faculte: 'F2', tc: false }, O_master: { faculte: 'F1', tc: false, master: true } };
const SPECS = { SP_A: 'O_master', SP_B: 'O_master' };
const NIVEAUX = { N_tc1: 'O_tc', N_z2: 'O_zoo', N_o: 'O_other', N_m1: 'O_master' };
const SEMESTRES = [
  { _id: 'S1', numero: 1, niveau: 'N_tc1' }, { _id: 'S2', numero: 2, niveau: 'N_tc1' },
  { _id: 'S3', numero: 3, niveau: 'N_z2' }, { _id: 'S4', numero: 4, niveau: 'N_z2' }, { _id: 'S5', numero: 5, niveau: 'N_z2' },
  { _id: 'Sx', numero: null, niveau: 'N_z2' }, { _id: 'S_o', numero: 1, niveau: 'N_o' },
  { _id: 'M1', numero: 1, niveau: 'N_m1' }, { _id: 'M2', numero: 2, niveau: 'N_m1' }, { _id: 'M3', numero: 3, niveau: 'N_m1' },
];
const db = { updates: [], user: null };
const chain = (v) => ({ select() { return this; }, lean() { return this; }, populate() { return this; }, distinct: async () => v, then: (r) => r(v) });

const fakes = {
  [`${root}/models/Option.js`]: {
    find: (q) => chain(Object.keys(OPTIONS).filter((id) => OPTIONS[id].faculte === q.faculte && OPTIONS[id].tc === q.troncCommun)),
    findById: (id) => chain(OPTIONS[id] ? { _id: id, actif: true, master: !!OPTIONS[id].master, faculte: { _id: OPTIONS[id].faculte, actif: true } } : null),
  },
  [`${root}/models/Specialite.js`]: {
    find: (q) => chain(Object.keys(SPECS).filter((id) => SPECS[id] === q.option).map((id) => ({ _id: id }))),
  },
  [`${root}/models/Niveau.js`]: {
    find: (q) => chain(Object.keys(NIVEAUX).filter((id) => q.option.$in.includes(NIVEAUX[id]))),
    findById: (id) => chain(NIVEAUX[id] ? { option: NIVEAUX[id] } : null),
  },
  [`${root}/models/Semestre.js`]: { find: (q) => chain(SEMESTRES.filter((s) => q.niveau.$in.includes(s.niveau))) },
  [`${root}/models/User.js`]: {
    findByIdAndUpdate: async (id, upd) => { db.updates.push(upd); Object.assign(db.user, upd); return db.user; },
    findById: () => chain({ ...db.user }),
  },
};
const origLoad = Module._load;
Module._load = function (request, parent) {
  let resolved = null; try { resolved = Module._resolveFilename(request, parent); } catch {}
  if (resolved && fakes[resolved]) return fakes[resolved];
  return origLoad.apply(this, arguments);
};

const A = require(`${root}/utils/academicAccess.js`);
const P = require(`${root}/controllers/profileController.js`);
const mkRes = () => ({ status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
const student = (o = {}) => ({ _id: 'u1', id: 'u1', role: 'student', createdAt: new Date('2026-01-01'), faculte: 'F1', option: 'O_zoo', semestreActuel: 3, semestreChangeLe: null, ...o });
const daysAgo = (n) => new Date(Date.now() - n * 86400000);

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };
  const sorted = (s) => Array.from(s).sort().join(',');

  // États de profil
  assert('profil complet', A.profileState(student()) === 'complete');
  assert('ancien compte sans parcours → legacy', A.profileState(student({ faculte: null, option: null, semestreActuel: null })) === 'legacy');
  assert('compte récent sans parcours → required', A.profileState(student({ faculte: null, option: null, semestreActuel: null, createdAt: new Date('2027-02-01') })) === 'required');
  assert('admin jamais restreint', A.profileState({ role: 'admin' }) === 'complete');

  // Fenêtre : actuel + précédents + 1 devant
  assert('fenêtre : S4 ouvert pour S3, S5 non', A.semestreWithinWindow(4, 3) && !A.semestreWithinWindow(5, 3) && A.semestreWithinWindow(1, 3));
  assert('fenêtre : numéro non défini → ouvert', A.semestreWithinWindow(null, 3));

  // Semestres autorisés : option + tronc commun, fenêtre
  let set = await A.getAcademicSemestreIds(student());
  assert('étudiant S3 (option zoo) → S1,S2 (tronc commun) + S3,S4,Sx', sorted(set) === 'S1,S2,S3,S4,Sx');
  assert('jamais S5 (trop loin) ni S_o (autre option)', !set.has('S5') && !set.has('S_o'));
  set = await A.getAcademicSemestreIds(student({ semestreActuel: 1 }));
  assert('étudiant S1 → tronc commun S1,S2 seulement (+ pas de S3 : fenêtre = S2)', sorted(set) === 'S1,S2' || sorted(set) === 'S1,S2,Sx');
  assert('legacy → aucune restriction (null)', (await A.getAcademicSemestreIds(student({ faculte: null, option: null, semestreActuel: null }))) === null);
  set = await A.getAcademicSemestreIds(student({ faculte: null, option: null, semestreActuel: null, createdAt: new Date('2027-02-01') }));
  assert('required → ensemble vide', set.size === 0);

  // Navigation
  assert('options de sa faculté : ok', (await A.canBrowseChildren(student(), 'options', 'F1')).ok);
  assert('options d\'une autre faculté : refusé', !(await A.canBrowseChildren(student(), 'options', 'F2')).ok);
  assert('niveaux de son option : ok', (await A.canBrowseChildren(student(), 'niveaux', 'O_zoo')).ok);
  assert('niveaux du tronc commun : ok', (await A.canBrowseChildren(student(), 'niveaux', 'O_tc')).ok);
  assert('niveaux d\'une autre option : refusé', !(await A.canBrowseChildren(student(), 'niveaux', 'O_other')).ok);
  assert('semestres d\'un niveau de son option : ok / autre option : refusé', (await A.canBrowseChildren(student(), 'semestres', 'N_z2')).ok && !(await A.canBrowseChildren(student(), 'semestres', 'N_o')).ok);
  assert('required : tout refusé', !(await A.canBrowseChildren(student({ faculte: null, option: null, semestreActuel: null, createdAt: new Date('2027-02-01') }), 'options', 'F1')).ok);
  assert('admin : jamais bloqué', (await A.canBrowseChildren({ role: 'admin' }, 'options', 'F2')).ok);

  // Passage au semestre suivant
  let res = mkRes(); db.user = student({ semestreChangeLe: daysAgo(10) });
  await P.nextSemester({ user: db.user }, res);
  assert('passage trop tôt (10 j) → 429, rien modifié', res.code === 429 && db.updates.length === 0 && !!res.body.disponibleLe);
  res = mkRes(); db.user = student({ semestreChangeLe: daysAgo(130) });
  await P.nextSemester({ user: db.user }, res);
  assert('passage après 130 j → 200, semestre 3 → 4', res.code === 200 && db.updates[0].semestreActuel === 4);
  res = mkRes(); db.updates = []; db.user = student({ semestreActuel: 12 });
  await P.nextSemester({ user: db.user }, res);
  assert('dernier semestre → refusé', res.code === 400 && db.updates.length === 0);
  res = mkRes(); db.user = student({ faculte: null, option: null, semestreActuel: null });
  await P.nextSemester({ user: db.user }, res);
  assert('sans parcours → refusé', res.code === 400);

  // Premier choix
  res = mkRes(); db.updates = []; db.user = student();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 4 } }, res);
  assert('parcours déjà défini → 403, modification refusée', res.code === 403 && db.updates.length === 0);
  const blank = () => student({ faculte: null, option: null, semestreActuel: null });
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_f2', semestre: 2 } }, res);
  assert('option d\'une autre faculté → 400', res.code === 400 && db.updates.length === 0);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 0 } }, res);
  assert('semestre 0 → 400', res.code === 400);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 2 } }, res);
  assert('premier choix valide → 200, parcours enregistré', res.code === 200 && db.updates[0].semestreActuel === 2 && db.updates[0].option === 'O_zoo');
  res = mkRes(); db.user = { ...blank(), role: 'admin' };
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 2 } }, res);
  assert('un admin n\'a pas de parcours étudiant → 403', res.code === 403);

  const master = (o = {}) => student({ option: 'O_master', semestreActuel: 1, ...o });
  // Spécialités du Master
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_master', semestre: 1 } }, res);
  assert('Master avec spécialités : sans spécialité → 400', res.code === 400 && /spécialité/.test(res.body.message || ''));
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_master', semestre: 1, specialite: 'SP_Z' } }, res);
  assert('spécialité inconnue / d\'une autre option → 400', res.code === 400);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 2, specialite: 'SP_A' } }, res);
  assert('option sans spécialité : la spécialité envoyée est ignorée (null)', res.code === 200 && db.updates.at(-1).specialite === null);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_master', semestre: 1, specialite: 'SP_A' } }, res);
  assert('Master + spécialité valide → 200 et enregistrée', res.code === 200 && db.updates.at(-1).specialite === 'SP_A');
  const cond = A.specialiteCondition(master({ specialite: 'SP_A' }));
  assert('condition UE : communes + celles de SP_A', JSON.stringify(cond) === JSON.stringify({ $or: [{ specialites: { $exists: false } }, { specialites: { $size: 0 } }, { specialites: 'SP_A' }] }));
  assert('sans spécialité : seulement les UE communes', A.specialiteCondition(master({ specialite: null })).$or.length === 2);
  assert('ancien compte (legacy) ou admin : aucune condition', A.specialiteCondition(student({ faculte: null, option: null, semestreActuel: null })) === null && A.specialiteCondition({ role: 'admin' }) === null);

  // Master : autre cycle, les semestres recommencent à S1 (S1 à S4), sans le tronc commun de Licence
  let mset = await A.getAcademicSemestreIds(master());
  assert('Master S1 → M1, M2 (un devant), pas M3', sorted(mset) === 'M1,M2');
  assert('Master : pas de tronc commun de Licence (S1/S2 tronc commun fermés)', !mset.has('S1') && !mset.has('S2'));
  assert('Master : pas les semestres d\'une autre option', !mset.has('S_o') && !mset.has('S3'));
  assert('Licence : toujours le tronc commun (non-régression)', (await A.getAcademicSemestreIds(student({ semestreActuel: 3 }))).has('S1'));
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_master', semestre: 1, specialite: 'SP_A' } }, res);
  assert('Master : démarre au semestre 1 → 200', res.code === 200 && db.updates.at(-1).semestreActuel === 1);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_master', semestre: 5, specialite: 'SP_A' } }, res);
  assert('Master : S5 → 400 (le Master va de S1 à S4)', res.code === 400);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 6 } }, res);
  assert('Licence : S6 → 200', res.code === 200);
  res = mkRes(); db.user = blank();
  await P.setAcademic({ user: db.user, body: { faculte: 'F1', option: 'O_zoo', semestre: 7 } }, res);
  assert('Licence : S7 → 400 (le Master est un autre cycle)', res.code === 400);
  res = mkRes(); db.updates = []; db.user = master({ semestreActuel: 4, semestreChangeLe: new Date('2020-01-01') });
  await P.nextSemester({ user: db.user }, res);
  assert('Master S4 → dernier semestre, refusé', res.code === 400 && db.updates.length === 0);

  console.log(ok ? '\nTOUS LES TESTS PASSENT' : '\nÉCHECS');
  process.exit(ok ? 0 : 1);
})();
