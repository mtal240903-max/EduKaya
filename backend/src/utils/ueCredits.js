const Ecu = require('../models/Ecu');
const Matiere = require('../models/Matiere');

// Crédits d'une UE : somme des crédits de ses ECU actifs ; s'il n'y a aucun ECU,
// les crédits propres de l'UE (Matiere.credits).
// Renvoie une Map matiereId → { creditsTotal, ecuCount }.
async function ueCreditsMap(matieres) {
  const ids = matieres.map((m) => m._id);
  const ecus = ids.length ? await Ecu.find({ matiere: { $in: ids }, actif: true }) : [];
  const byUe = new Map();
  for (const e of ecus) {
    const k = String(e.matiere);
    const cur = byUe.get(k) || { sum: 0, n: 0 };
    cur.sum += e.credits; cur.n += 1;
    byUe.set(k, cur);
  }
  const out = new Map();
  for (const m of matieres) {
    const agg = byUe.get(String(m._id));
    out.set(String(m._id), agg ? { creditsTotal: agg.sum, ecuCount: agg.n } : { creditsTotal: m.credits || 0, ecuCount: 0 });
  }
  return out;
}

// Total des crédits par semestre (UE actives uniquement). Map semestreId → total.
async function semestreCreditsMap(semestreIds) {
  if (!semestreIds.length) return new Map();
  const matieres = await Matiere.find({ semestre: { $in: semestreIds }, actif: true });
  const credits = await ueCreditsMap(matieres);
  const out = new Map(semestreIds.map((id) => [String(id), 0]));
  for (const m of matieres) {
    out.set(String(m.semestre), out.get(String(m.semestre)) + credits.get(String(m._id)).creditsTotal);
  }
  return out;
}

module.exports = { ueCreditsMap, semestreCreditsMap };
