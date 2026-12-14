// Import de la table de spéciation « Licence 1 Tronc commun » (S1 + S2).
//
//   node scripts/seedL1TroncCommun.js "Nom exact de la faculté"            ← SIMULATION (ne modifie rien)
//   node scripts/seedL1TroncCommun.js "Nom exact de la faculté" --apply    ← applique
//
// Sûr à relancer : tout ce qui existe déjà (même nom) est réutilisé, jamais dupliqué ni supprimé.
// Les UE déjà créées (avec leurs documents) gardent leurs documents : on leur ajoute seulement les ECU.
require('dotenv').config();
const mongoose = require('mongoose');
const Faculte = require('../src/models/Faculte');
const Option = require('../src/models/Option');
const Niveau = require('../src/models/Niveau');
const Semestre = require('../src/models/Semestre');
const Matiere = require('../src/models/Matiere');
const Ecu = require('../src/models/Ecu');
const data = require('./data-l1-tronc-commun');

// Vérifie la saisie : crédits des UE et total par semestre.
function verifyData() {
  const problems = [];
  for (const s of data.semestres) {
    const expected = data.creditsUE[s.numero];
    let total = 0;
    s.ues.forEach((ue, i) => {
      const sum = ue.ecus.reduce((a, [, c]) => a + c, 0);
      total += sum;
      if (expected && expected[i] !== sum) problems.push(`S${s.numero} « ${ue.nom} » : ${sum} crédits calculés, ${expected[i]} attendus`);
    });
    if (total !== data.totalSemestre) problems.push(`S${s.numero} : total ${total} au lieu de ${data.totalSemestre}`);
  }
  return problems;
}

const ci = (s) => new RegExp(`^${s.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');

async function findOrPlan(Model, filter, create, label, apply, log) {
  const found = await Model.findOne(filter);
  if (found) { log.reused++; return found; }
  log.created.push(label);
  return apply ? Model.create(create) : { _id: null, __planned: true };
}

async function main() {
  const faculteNom = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!faculteNom || faculteNom.startsWith('--')) {
    console.error('Usage : node scripts/seedL1TroncCommun.js "Nom exact de la faculté" [--apply]');
    process.exit(1);
  }
  const problems = verifyData();
  if (problems.length) { console.error('Données incohérentes :\n- ' + problems.join('\n- ')); process.exit(1); }

  await mongoose.connect(process.env.MONGO_URI);
  const faculte = await Faculte.findOne({ nom: ci(faculteNom) });
  if (!faculte) {
    const all = (await Faculte.find({}).select('nom')).map((f) => f.nom).join(', ') || '(aucune)';
    console.error(`Faculté introuvable : « ${faculteNom} ». Facultés existantes : ${all}`);
    process.exit(1);
  }

  const log = { created: [], reused: 0 };
  console.log(apply ? '== APPLICATION ==' : '== SIMULATION (rien n\'est modifié, ajoute --apply pour appliquer) ==');

  const option = await findOrPlan(Option, { faculte: faculte._id, nom: ci(data.option) }, { nom: data.option, faculte: faculte._id, troncCommun: true }, `Option « ${data.option} »`, apply, log);
  if (apply && option.troncCommun === false) { option.troncCommun = true; await option.save(); }
  const niveau = await findOrPlan(Niveau, { option: option._id, nom: ci(data.niveau) }, { nom: data.niveau, option: option._id }, `Niveau « ${data.niveau} »`, apply, log);

  for (const s of data.semestres) {
    const sem = await findOrPlan(Semestre, { niveau: niveau._id, nom: ci(s.nom) }, { nom: s.nom, niveau: niveau._id, numero: s.numero }, `Semestre « ${s.nom} »`, apply, log);
    if (apply && sem.numero == null) { sem.numero = s.numero; await sem.save(); }
    for (const ue of s.ues) {
      const m = await findOrPlan(Matiere, { semestre: sem._id, nom: ci(ue.nom) }, { nom: ue.nom, semestre: sem._id }, `UE « ${ue.nom} » (${s.nom})`, apply, log);
      for (const [ecuNom, credits] of ue.ecus) {
        await findOrPlan(Ecu, { matiere: m._id, nom: ci(ecuNom) }, { nom: ecuNom, matiere: m._id, credits }, `ECU « ${ecuNom} » (${credits} cr.) dans ${ue.nom}`, apply, log);
      }
    }
  }

  console.log(`Déjà existants et réutilisés : ${log.reused}`);
  console.log(`${apply ? 'Créés' : 'À créer'} : ${log.created.length}`);
  log.created.forEach((l) => console.log('  + ' + l));
  await mongoose.disconnect();
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { verifyData };
