const mongoose = require('mongoose');
const Faculte = require('../models/Faculte');
const Option = require('../models/Option');
const Niveau = require('../models/Niveau');
const Semestre = require('../models/Semestre');
const Matiere = require('../models/Matiere');
const { getAccessibleMatiereIds, getAccessibleSemestreIds } = require('./accessControl');
const { profileState, allowedOptionIds, canBrowseChildren, specialiteCondition, niveauMatchesCycle, userIsMaster } = require('./academicAccess');

// 🟢 Navigation selon la structure académique du Super Admin, partagée par la
// Bibliothèque (on compte des documents) et la Révision (on compte des questions) :
// Faculté → Option → Niveau → Semestre → Matière.
// Ne renvoie que les branches ACTIVES. Pour chaque élément : le nombre d'éléments
// (épreuves / questions) que CET utilisateur peut réellement ouvrir en dessous
// (même règle d'accès que les listes) et, pour semestres/matières, s'il est verrouillé.
const BROWSE_LEVELS = {
  facultes:  { Model: Faculte,  parentField: null },
  options:   { Model: Option,   parentField: 'faculte' },
  niveaux:   { Model: Niveau,   parentField: 'option' },
  semestres: { Model: Semestre, parentField: 'niveau' },
  matieres:  { Model: Matiere,  parentField: 'semestre' },
};

// Remonte le nombre d'épreuves de chaque matière jusqu'à l'ancêtre situé au niveau
// demandé (0 = matière, 1 = semestre, 2 = niveau, 3 = option, 4 = faculté).
// Une épreuve dont la chaîne contient une branche désactivée n'est pas comptée.
function rollUpCounts(perMatiere, maps, targetIndex) {
  const parentOf = [maps.matiere, maps.semestre, maps.niveau, maps.option]; // niveau i → parent (niveau i+1)
  const counts = new Map();
  for (const row of perMatiere) {
    let id = String(row._id);
    if (!maps.matiere.has(id)) continue;            // matière désactivée/inexistante
    let ok = true;
    for (let step = 0; step < targetIndex; step++) {
      id = parentOf[step].get(id);
      if (id === undefined) { ok = false; break; }
      if (step + 1 <= 3 && !parentOf[step + 1].has(id)) { ok = false; break; } // parent désactivé
    }
    if (ok) counts.set(id, (counts.get(id) || 0) + row.n);
  }
  return counts;
}
// opts : { model, match, countField } — le modèle à compter (Document, Question…),
// son filtre « actif », et le nom du champ renvoyé ('documentCount', 'questionCount').
async function browseHierarchy(req, res, { model, match, countField }) {
  try {
    const levelName = req.query.level || 'facultes';
    const def = BROWSE_LEVELS[levelName];
    if (!def) return res.status(400).json({ status: 'error', message: `Niveau inconnu : "${levelName}".` });
    const { parentId } = req.query;
    if (def.parentField && !parentId) {
      return res.status(400).json({ status: 'error', message: 'parentId est requis pour ce niveau.' });
    }

    // 🟢 Un étudiant n'ouvre que sa faculté / son option (+ tronc commun) : refus côté serveur.
    if (req.user.role === 'student' && def.parentField) {
      const gate = await canBrowseChildren(req.user, levelName, parentId);
      if (!gate.ok) return res.status(403).json({ status: 'error', message: gate.message });
    }

    const filter = { actif: true };
    if (def.parentField) filter[def.parentField] = parentId;
    // 🟢 Master : une UE propre à une autre spécialité n'apparaît pas dans la liste.
    if (levelName === 'matieres') Object.assign(filter, specialiteCondition(req.user) || {});
    let items = await def.Model.find(filter).sort({ nom: 1 }).lean();
    // 🟢 Les niveaux de Master n'apparaissent pas à un étudiant de Licence (le cycle suit le niveau).
    if (levelName === 'niveaux' && req.user.role === 'student' && profileState(req.user) !== 'legacy') {
      const master = await userIsMaster(req.user);
      items = items.filter((n) => niveauMatchesCycle(n, master));
    }

    const isStudent = req.user.role === 'student';
    const [accessibleMatiereIds, accessibleSemestreIds] = isStudent
      ? await Promise.all([getAccessibleMatiereIds(req.user.id), getAccessibleSemestreIds(req.user.id)])
      : [null, null];

    // Nombre d'épreuves actives par matière (limité aux matières accessibles pour un étudiant)
    const docMatch = { ...match };
    if (isStudent) docMatch.matiere = { $in: accessibleMatiereIds.map((id) => new mongoose.Types.ObjectId(id)) };
    const perMatiere = await model.aggregate([
      { $match: docMatch },
      { $group: { _id: '$matiere', n: { $sum: 1 } } },
    ]);

    // Remonte chaque matière jusqu'au niveau demandé (branches actives uniquement)
    const [matieres, semestres, niveaux, options] = await Promise.all([
      Matiere.find({ actif: true }).select('semestre').lean(),
      Semestre.find({ actif: true }).select('niveau').lean(),
      Niveau.find({ actif: true }).select('option').lean(),
      Option.find({ actif: true }).select('faculte').lean(),
    ]);
    const toMap = (arr, key) => new Map(arr.map((x) => [String(x._id), String(x[key])]));
    const maps = {
      matiere: toMap(matieres, 'semestre'),
      semestre: toMap(semestres, 'niveau'),
      niveau: toMap(niveaux, 'option'),
      option: toMap(options, 'faculte'),
    };
    const targetIndex = { matieres: 0, semestres: 1, niveaux: 2, options: 3, facultes: 4 }[levelName];
    const counts = rollUpCounts(perMatiere, maps, targetIndex);

    const accessibleSemestreSet = isStudent ? new Set(accessibleSemestreIds) : null;

    // Verrous « faculté / option » pour l'affichage (les facultés restent TOUTES visibles).
    const restricted = isStudent && profileState(req.user) !== 'legacy';
    let ownFaculte = null; let ownOptions = null;
    if (restricted) {
      const u = req.user;
      ownFaculte = u.faculte ? String(u.faculte) : null;
      if (levelName === 'options' && u.faculte) ownOptions = new Set(await allowedOptionIds(u));
    }
    const result = items.map((it) => {
      const out = { _id: it._id, nom: it.nom, [countField]: counts.get(String(it._id)) || 0 };
      if (levelName === 'facultes') out.logoUrl = it.logoUrl || null;
      if (restricted && levelName === 'facultes') out.locked = String(it._id) !== ownFaculte;
      if (restricted && levelName === 'options') out.locked = !(ownOptions && ownOptions.has(String(it._id)));
      if (levelName === 'options') { out.troncCommun = !!it.troncCommun; out.master = !!it.master; }
      if (isStudent && levelName === 'semestres') out.locked = !accessibleSemestreSet.has(String(it._id));
      if (isStudent && levelName === 'matieres') out.locked = !accessibleSemestreSet.has(String(parentId));
      return out;
    });

    res.status(200).json({ status: 'success', level: levelName, count: result.length, items: result });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
}

module.exports = { browseHierarchy, rollUpCounts };
