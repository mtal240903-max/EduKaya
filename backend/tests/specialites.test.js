// Test hors-ligne : crédits par spécialité d'un semestre de Master. Lancer : node tests/specialites.test.js
const root = require('path').resolve(__dirname, '../src');
const Matiere = require(`${root}/models/Matiere.js`);
const Ecu = require(`${root}/models/Ecu.js`);
const Specialite = require(`${root}/models/Specialite.js`);
const { semestreSpecialiteCredits } = require(`${root}/utils/ueCredits.js`);

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };

  Ecu.find = async () => [];
  Matiere.find = async () => [
    { _id: 'U1', semestre: 'S1', credits: 20, specialites: [] },
    { _id: 'U2', semestre: 'S1', credits: 10, specialites: ['SP_A'] },
    { _id: 'U3', semestre: 'S1', credits: 10, specialites: ['SP_B'] },
    { _id: 'U4', semestre: 'S1', credits: 4, specialites: ['SP_A', 'SP_B'] }, // commune à deux spécialités
  ];
  let m = await semestreSpecialiteCredits(['S1']);
  const d = m.get('S1');
  const byId = Object.fromEntries(d.parSpecialite.map((x) => [x._id, x.credits]));
  assert('UE communes = 20 crédits', d.creditsCommun === 20);
  assert('SP_A = commun 20 + 10 + UE partagée 4 = 34', byId.SP_A === 34);
  assert('SP_B = commun 20 + 10 + UE partagée 4 = 34', byId.SP_B === 34);

  Matiere.find = async () => [{ _id: 'U1', semestre: 'S2', credits: 30, specialites: [] }];
  m = await semestreSpecialiteCredits(['S2']);
  assert('semestre sans UE de spécialité : aucun détail', !m.has('S2'));

  const err = await new Specialite({ nom: 'Génie logiciel', option: '507f1f77bcf86cd799439011' }).validate().then(() => null, (e) => e);
  assert('Modèle Spécialité valide', err === null);
  const err2 = await new Specialite({ nom: '  ' }).validate().then(() => null, (e) => e);
  assert('Spécialité sans nom ni option refusée', !!err2);

<<<<<<< HEAD
=======
  // Liste publique (inscription) : seulement facultés / options / spécialités actives, jamais le reste
  const H = require(`${root}/controllers/hierarchyController.js`);
  const Faculte = require(`${root}/models/Faculte.js`);
  let seen = null;
  Faculte.find = (f) => { seen = f; return { sort: () => ({ select: () => ({ lean: async () => [{ _id: 'F1', nom: 'Sciences' }] }) }) }; };
  const mkRes = () => ({ code: 200, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } });
  let r = mkRes();
  await H.getPublicLevel({ params: { level: 'facultes' }, query: {} }, r);
  assert('public : facultés actives renvoyées', r.code === 200 && r.body.items.length === 1 && seen.actif === true);
  r = mkRes();
  await H.getPublicLevel({ params: { level: 'matieres' }, query: {} }, r);
  assert('public : les UE (contenu) ne sont PAS exposées', r.code === 404);
  r = mkRes();
  await H.getPublicLevel({ params: { level: 'options' }, query: {} }, r);
  assert('public : options sans faculté → 400', r.code === 400);

>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
  console.log(ok ? '\nTOUS LES TESTS PASSENT' : '\nÉCHECS');
  process.exit(ok ? 0 : 1);
})();
