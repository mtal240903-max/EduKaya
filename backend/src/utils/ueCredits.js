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

// 🟢 Pour un semestre qui contient des UE de spécialité (Master) : total des UE communes
// et total de CHAQUE spécialité (commun + ses UE propres = ce que vise l'étudiant : 30).
// Map semestreId → { creditsCommun, parSpecialite: [{ _id, credits }] } ; rien pour un semestre sans spécialité.
async function semestreSpecialiteCredits(semestreIds) {
  const out = new Map();
  if (!semestreIds.length) return out;
  const matieres = await Matiere.find({ semestre: { $in: semestreIds }, actif: true });
  if (!matieres.some((m) => m.specialites && m.specialites.length)) return out;
  const credits = await ueCreditsMap(matieres);
  const by = new Map();
  for (const m of matieres) {
    const key = String(m.semestre);
    const cur = by.get(key) || { commun: 0, spec: new Map() };
    const c = credits.get(String(m._id)).creditsTotal;
    if (!m.specialites || !m.specialites.length) cur.commun += c;
    else for (const s of m.specialites) cur.spec.set(String(s), (cur.spec.get(String(s)) || 0) + c);
    by.set(key, cur);
  }
  for (const [key, cur] of by) {
    if (!cur.spec.size) continue;
    out.set(key, {
      creditsCommun: cur.commun,
      parSpecialite: Array.from(cur.spec, ([id, c]) => ({ _id: id, credits: cur.commun + c })),
    });
  }
  return out;
}

module.exports = { ueCreditsMap, semestreCreditsMap, semestreSpecialiteCredits };
