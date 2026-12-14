// Test hors-ligne : validation des champs ECU / seuil / n° de semestre. Lancer : node tests/hierarchy-ecu.test.js
const root = require('path').resolve(__dirname, '../src');
const { _pickExtras: pick } = require(`${root}/controllers/hierarchyController.js`);
const Ecu = require(`${root}/models/Ecu.js`);
const { verifyData } = require('../scripts/seedL1TroncCommun.js');

(async () => {
  let ok = true;
  const assert = (l, c) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + l); if (!c) ok = false; };

  assert('ECU : poidsTD seul → Devoir complète à 100', JSON.stringify(pick('ecus', { credits: 2, poidsTD: 30 }).values) === JSON.stringify({ credits: 2, poidsTD: 30, poidsDevoir: 70 }));
  assert('ECU : poidsDevoir seul → TD complète à 100', pick('ecus', { poidsDevoir: 55 }).values.poidsTD === 45);
  assert('ECU : crédits négatifs refusés', !!pick('ecus', { credits: -1 }).error);
  assert('ECU : crédits non numériques refusés', !!pick('ecus', { credits: 'abc' }).error);
  assert('ECU : poids > 100 refusé', !!pick('ecus', { poidsTD: 120 }).error);
  assert('Faculté : seuil 12 accepté', pick('facultes', { seuilValidation: 12 }).values.seuilValidation === 12);
  assert('Faculté : seuil 25 refusé', !!pick('facultes', { seuilValidation: 25 }).error);
  assert('Semestre : numéro 3 accepté, 2.5 refusé, vide → null', pick('semestres', { numero: 3 }).values.numero === 3 && !!pick('semestres', { numero: 2.5 }).error && pick('semestres', { numero: '' }).values.numero === null);
  assert('Niveau : aucun champ numérique (ignoré)', Object.keys(pick('niveaux', { credits: 5 }).values).length === 0);

  // Validation du modèle (somme des poids = 100)
  const mk = (extra) => new Ecu({ nom: 'X', matiere: '507f1f77bcf86cd799439011', credits: 2, ...extra });
  let err = await mk({ poidsTD: 40, poidsDevoir: 60 }).validate().then(() => null, (e) => e);
  assert('Modèle : 40/60 valide', err === null);
  err = await mk({ poidsTD: 50, poidsDevoir: 60 }).validate().then(() => null, (e) => e);
  assert('Modèle : 50/60 refusé (≠ 100)', !!err);
  err = await mk({}).validate().then(() => null, (e) => e);
  assert('Modèle : valeurs par défaut 40/60 valides', err === null);

  assert('Import L1 : crédits cohérents avec le PDF (S1 et S2 = 30)', verifyData().length === 0);

  console.log(ok ? '\nTOUS LES TESTS PASSENT' : '\nÉCHECS');
  process.exit(ok ? 0 : 1);
})();
