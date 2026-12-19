// Test hors-ligne : inscription complète (création du compte, puis parcours). Lancer : node tests/register-flow.test.js
process.env.JWT_SECRET = 'a'.repeat(64); process.env.JWT_REFRESH_SECRET = 'b'.repeat(64);
const root = require('path').resolve(__dirname, '../src');
const User = require(`${root}/models/User.js`);
const Option = require(`${root}/models/Option.js`);
const Faculte = require(`${root}/models/Faculte.js`);
const Specialite = require(`${root}/models/Specialite.js`);
const auth = require(`${root}/controllers/authController.js`);
const profile = require(`${root}/controllers/profileController.js`);
const H = require(`${root}/controllers/hierarchyController.js`);

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };
  const mkRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });

  // 1. Listes publiques : un ancien document sans champ `actif` reste visible, un `actif:false` est masqué
  let filterSeen = null;
  Faculte.find = (f) => { filterSeen = f; return { sort: () => ({ select: () => ({ lean: async () => [{ _id: 'F1', nom: 'Sciences' }] }) }) }; };
  let res = mkRes();
  await H.getPublicLevel({ params: { level: 'facultes' }, query: {} }, res);
  assert('liste publique des facultés : 200 et un élément', res.code === 200 && res.body.items.length === 1);
  assert('filtre tolérant ($ne:false)', JSON.stringify(filterSeen) === JSON.stringify({ actif: { $ne: false } }));
  res = mkRes();
  await H.getPublicLevel({ params: { level: 'matieres' }, query: {} }, res);
  assert('niveau privé refusé sur la route publique', res.code === 404);

  // 2. Création du compte
  const store = {};
  User.findOne = async () => null;
  User.create = async (d) => { const u = { _id: 'U1', role: 'student', createdAt: new Date(), ...d, save: async () => {} }; store.u = u; return u; };
  let r = mkRes();
  await auth.register({ body: { nom: 'Awa', email: 'Awa@Test.com', password: 'motdepasse1' } }, r);
  assert('inscription : 201 + jetons', r.code === 201 && r.body.accessToken && r.body.refreshToken);
  assert('profil non choisi : profil "required"', r.body.user.profil === 'required');
  r = mkRes();
  await auth.register({ body: { nom: 'Awa', email: 'pas-un-email', password: 'motdepasse1' } }, r);
  assert('e-mail invalide refusé', r.code === 400);
  r = mkRes();
  await auth.register({ body: { nom: 'Awa', email: 'a@b.co', password: 'court' } }, r);
  assert('mot de passe < 8 caractères refusé', r.code === 400);
  User.findOne = async () => ({ _id: 'X' });
  r = mkRes();
  await auth.register({ body: { nom: 'Awa', email: 'a@b.co', password: 'motdepasse1' } }, r);
  assert('e-mail déjà utilisé refusé', r.code === 400);

  // 3. Parcours juste après l'inscription (Licence, puis Master avec spécialité)
  const OPT = {
    OL: { _id: 'OL', actif: true, master: false, troncCommun: false, faculte: { _id: 'F1', actif: true } },
    OM: { _id: 'OM', actif: true, master: true, troncCommun: false, faculte: { _id: 'F1', actif: true } },
  };
  Option.findById = (id) => ({ populate: async () => OPT[id], select: () => ({ lean: async () => OPT[id] }) });
  let specs = [];
  Specialite.find = () => ({ select: () => ({ lean: async () => specs }) });
  let saved = null;
  User.findByIdAndUpdate = async (id, upd) => { saved = upd; return {}; };
  User.findById = () => ({ populate() { return this; }, then: (rs) => rs({ _id: 'U1', nom: 'Awa', role: 'student', faculte: 'F1', option: 'OL', semestreActuel: 1, parcoursChanges: [] }) });

  const fresh = { id: 'U1', role: 'student', faculte: null, option: null, semestreActuel: null };
  r = mkRes();
  await profile.setAcademic({ user: fresh, body: { faculte: 'F1', option: 'OL', semestre: 1 } }, r);
  assert('parcours Licence S1 enregistré', r.code === 200 && saved && saved.semestreActuel === 1);
  r = mkRes();
  await profile.setAcademic({ user: fresh, body: { faculte: 'F1', option: 'OL', semestre: 7 } }, r);
  assert('Licence S7 refusé', r.code === 400);
  specs = [{ _id: 'SP1' }];
  r = mkRes();
  await profile.setAcademic({ user: fresh, body: { faculte: 'F1', option: 'OM', semestre: 1 } }, r);
  assert('Master avec spécialités : spécialité obligatoire', r.code === 400);
  r = mkRes();
  await profile.setAcademic({ user: fresh, body: { faculte: 'F1', option: 'OM', specialite: 'SP1', semestre: 1 } }, r);
  assert('Master S1 + spécialité enregistré', r.code === 200 && saved.specialite === 'SP1');
  r = mkRes();
  await profile.setAcademic({ user: { ...fresh, faculte: 'F1', option: 'OL', semestreActuel: 2 }, body: { faculte: 'F1', option: 'OL', semestre: 1 } }, r);
  assert('parcours déjà choisi : refusé (passer par « Changer de parcours »)', r.code === 403);

  console.log(ok ? '\nTOUT PASSE' : '\nÉCHEC'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
