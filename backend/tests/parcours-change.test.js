// Test hors-ligne : quota de changements de parcours. Lancer : node tests/parcours-change.test.js
const root = require('path').resolve(__dirname, '../src');
const { parcoursQuota, isParcoursChange } = require(`${root}/utils/parcoursChange.js`);
const User = require(`${root}/models/User.js`);
const Option = require(`${root}/models/Option.js`);
const Specialite = require(`${root}/models/Specialite.js`);
const ctrl = require(`${root}/controllers/profileController.js`);

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };
  const DAY = 86400000;
  const now = new Date('2027-03-01T12:00:00Z');
  const ago = (d) => ({ le: new Date(now - d * DAY) });

  let q = parcoursQuota({ parcoursChanges: [] }, now);
  assert('aucun changement : 2 restants sur 2', q.max === 2 && q.restants === 2 && q.prochainLe === null);
  q = parcoursQuota({ parcoursChanges: [ago(30)] }, now);
  assert('1 changement : 1 restant', q.utilises === 1 && q.restants === 1);
  q = parcoursQuota({ parcoursChanges: [ago(300), ago(30)] }, now);
  assert('2 changements récents : 0 restant', q.restants === 0);
  assert('prochaine date = plus ancien + 365 j', q.prochainLe.getTime() === new Date(now - 300 * DAY).getTime() + 365 * DAY);
  q = parcoursQuota({ parcoursChanges: [ago(400), ago(30)] }, now);
  assert('un changement vieux de plus de 12 mois ne compte plus', q.utilises === 1 && q.restants === 1);
  process.env.PARCOURS_CHANGE_MAX = '1'; process.env.PARCOURS_CHANGE_DAYS = '100';
  q = parcoursQuota({ parcoursChanges: [ago(50)] }, now);
  assert('quota réglable par variables (1 / 100 j)', q.max === 1 && q.restants === 0 && q.windowDays === 100);
  delete process.env.PARCOURS_CHANGE_MAX; delete process.env.PARCOURS_CHANGE_DAYS;

  const u = { faculte: 'F1', option: 'O1', specialite: null };
  assert('seul le semestre change : pas un changement de parcours', !isParcoursChange(u, { faculte: 'F1', option: 'O1', specialite: null }));
  assert('option différente : changement', isParcoursChange(u, { faculte: 'F1', option: 'O2', specialite: null }));
  assert('faculté différente : changement', isParcoursChange(u, { faculte: 'F2', option: 'O1', specialite: null }));
  assert('spécialité différente : changement', isParcoursChange({ ...u, specialite: 'S1' }, { faculte: 'F1', option: 'O1', specialite: 'S2' }));

  // --- Contrôleur avec faux modèles ---
  const mkRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
  const fakeOpt = (o) => ({ populate: async () => o, select: () => ({ lean: async () => o }), then: (r) => r(o) });
  const OPTS = {
    O1: { _id: 'O1', actif: true, master: false, troncCommun: false, faculte: { _id: 'F1', actif: true } },
    O2: { _id: 'O2', actif: true, master: true, troncCommun: false, faculte: { _id: 'F1', actif: true } },
    OT: { _id: 'OT', actif: true, master: false, troncCommun: true, faculte: { _id: 'F1', actif: true } },
  };
  Option.findById = (id) => {
    const o = OPTS[id];
    const chain = { populate: async () => o, select: () => ({ lean: async () => o }) };
    return chain;
  };
  Specialite.find = () => ({ select: () => ({ lean: async () => [] }) });
  let saved = null;
  User.findByIdAndUpdate = async (id, upd) => { saved = upd; return {}; };
  User.findById = () => ({ populate() { return this; }, then: (r) => r({ _id: 'U', nom: 'T', role: 'student', faculte: 'F1', option: 'O2', semestreActuel: 1, parcoursChanges: [] }) });

  const base = { id: 'U', role: 'student', faculte: 'F1', option: 'O1', semestreActuel: 3, parcoursChanges: [] };
  let res = mkRes();
  await ctrl.changeParcours({ user: base, body: { faculte: 'F1', option: 'O2', semestre: 1 } }, res);
  assert('changement Licence → Master accepté', res.code === 200 && saved && saved.$push && saved.semestreActuel === 1);

  saved = null; res = mkRes();
  const recents = [{ le: new Date(Date.now() - 10 * DAY) }, { le: new Date(Date.now() - 20 * DAY) }];
  await ctrl.changeParcours({ user: { ...base, parcoursChanges: recents }, body: { faculte: 'F1', option: 'O2', semestre: 1 } }, res);
  assert('3e changement en 12 mois refusé (429), rien enregistré', res.code === 429 && saved === null && !!res.body.disponibleLe);

  saved = null; res = mkRes();
  await ctrl.changeParcours({ user: base, body: { faculte: 'F1', option: 'O1', semestre: 5 } }, res);
  assert('seul le semestre change : refusé', res.code === 400 && saved === null);

  saved = null; res = mkRes();
  await ctrl.changeParcours({ user: { ...base, option: 'OT', parcoursChanges: recents }, body: { faculte: 'F1', option: 'O1', semestre: 1 } }, res);
  assert('sortir d’un ancien choix « Tronc commun » : gratuit, même quota épuisé', res.code === 200 && saved && !saved.$push);

  saved = null; res = mkRes();
  await ctrl.changeParcours({ user: { ...base, role: 'admin' }, body: {} }, res);
  assert('un non-étudiant ne peut pas', res.code === 403);

  saved = null; res = mkRes();
  await ctrl.changeParcours({ user: { id: 'U', role: 'student', faculte: null, option: null, createdAt: new Date() }, body: {} }, res);
  assert('profil non choisi : doit passer par le premier choix', res.code === 400);

  console.log(ok ? '\nTOUT PASSE' : '\nÉCHEC'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
