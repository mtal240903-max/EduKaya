const Faculte = require('../models/Faculte');
const Option = require('../models/Option');
const Niveau = require('../models/Niveau');
const Semestre = require('../models/Semestre');
const Matiere = require('../models/Matiere');
const Chapitre = require('../models/Chapitre');
const Ecu = require('../models/Ecu');
const Specialite = require('../models/Specialite');
const User = require('../models/User');
const { fromSemestre, fromMatiere, fromChapitre, fromEcu } = require('../utils/breadcrumb');
const { ueCreditsMap, semestreCreditsMap, semestreSpecialiteCredits } = require('../utils/ueCredits');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { uploadBufferToCloudinary } = require('../utils/cloudinaryUpload');
const { looksLikeImage } = require('../middleware/uploadMiddleware');
const { zoneSetsFor } = require('../utils/adminZones');
const { specialiteCondition, guardStudentLevel } = require('../utils/academicAccess');

// 🟢 Un seul contrôleur pour les 6 niveaux plutôt que 6 fichiers quasi identiques.
// Chaque niveau connaît son modèle Mongoose, le nom du champ qui référence son
// parent (null pour la racine), et le niveau enfant (pour bloquer une suppression
// tant que des enfants existent encore dessous).
const LEVELS = {
  facultes:  { Model: Faculte,  parentField: null,       parentLevel: null,       childLevel: 'options' },
  options:   { Model: Option,   parentField: 'faculte',  parentLevel: 'facultes', childLevel: 'niveaux', otherChildren: ['specialites'] },
  niveaux:   { Model: Niveau,   parentField: 'option',   parentLevel: 'options',  childLevel: 'semestres' },
  semestres: { Model: Semestre, parentField: 'niveau',   parentLevel: 'niveaux',  childLevel: 'matieres' },
  // « matieres » = les UE de l'app. Une UE peut avoir des chapitres ET des ECU.
  matieres:  { Model: Matiere,  parentField: 'semestre', parentLevel: 'semestres', childLevel: 'chapitres', otherChildren: ['ecus'] },
  // Spécialités d'une option de Master (les UE propres à une spécialité la listent dans `specialites`).
  specialites: { Model: Specialite, parentField: 'option', parentLevel: 'options', childLevel: null },
  chapitres: { Model: Chapitre, parentField: 'matiere',  parentLevel: 'matieres', childLevel: null },
  ecus:      { Model: Ecu,      parentField: 'matiere',  parentLevel: 'matieres', childLevel: null },
};

// 🟢 Champs numériques supplémentaires que le Super Admin peut régler, par niveau.
const EXTRA_FIELDS = {
  facultes:  { seuilValidation: { min: 0, max: 20 } },
  options:   { troncCommun: { boolean: true }, master: { boolean: true } },
  niveaux:   { master: { boolean: true } },
  semestres: { numero: { min: 1, max: 12, integer: true, nullable: true } },
  matieres:  { credits: { min: 0 } },
  ecus:      { credits: { min: 0 }, poidsTD: { min: 0, max: 100 }, poidsDevoir: { min: 0, max: 100 } },
};

// Lit et valide les champs supplémentaires du corps de requête. Renvoie { values } ou { error }.
// Pour un ECU, si un seul des deux poids est donné, l'autre complète à 100 %.
function pickExtras(levelName, body) {
  const spec = EXTRA_FIELDS[levelName] || {};
  const values = {};
  for (const [key, rule] of Object.entries(spec)) {
    if (body[key] === undefined) continue;
    if (rule.boolean) { values[key] = body[key] === true || body[key] === 'true'; continue; }
    if ((body[key] === null || body[key] === '') && rule.nullable) { values[key] = null; continue; }
    const n = Number(body[key]);
    if (body[key] === '' || body[key] === null || Number.isNaN(n)) return { error: `Valeur invalide pour "${key}".` };
    if (rule.min !== undefined && n < rule.min) return { error: `"${key}" doit être au moins ${rule.min}.` };
    if (rule.max !== undefined && n > rule.max) return { error: `"${key}" doit être au plus ${rule.max}.` };
    if (rule.integer && !Number.isInteger(n)) return { error: `"${key}" doit être un nombre entier.` };
    values[key] = n;
  }
  if (levelName === 'ecus') {
    if (values.poidsTD !== undefined && values.poidsDevoir === undefined) values.poidsDevoir = 100 - values.poidsTD;
    if (values.poidsDevoir !== undefined && values.poidsTD === undefined) values.poidsTD = 100 - values.poidsDevoir;
  }
  return { values };
}

// 🟢 Liste de spécialités d'une UE : chaque spécialité doit appartenir à l'option de son semestre.
// Renvoie { ids } (tableau d'ObjectId en texte, vide = UE commune) ou { error }.
async function checkUeSpecialites(semestreId, raw) {
  const list = Array.isArray(raw) ? raw : (raw === null || raw === '' ? [] : [raw]);
  const ids = Array.from(new Set(list.map(String)));
  if (!ids.length) return { ids: [] };
  const semestre = await Semestre.findById(semestreId).populate('niveau', 'option').lean();
  const optionId = semestre && semestre.niveau && semestre.niveau.option ? String(semestre.niveau.option) : null;
  const found = await Specialite.find({ _id: { $in: ids } }).select('option').lean();
  if (found.length !== ids.length || found.some((s) => String(s.option) !== optionId)) {
    return { error: "Une spécialité choisie n'appartient pas à l'option de ce semestre." };
  }
  return { ids };
}

function resolveLevel(req, res) {
  const level = LEVELS[req.params.level];
  if (!level) {
    res.status(404).json({ status: 'error', message: `Niveau inconnu : "${req.params.level}".` });
    return null;
  }
  return level;
}

// GET /api/hierarchy/:level?parentId=...
// Sans parentId sur un niveau qui a un parent : renvoie tout (utile pour un écran plat/recherche).
// 🟢 Liste PUBLIQUE (sans connexion) pour l'écran d'inscription : facultés, options d'une faculté,
// spécialités d'une option. Uniquement les éléments actifs et seulement le nom + les indicateurs
// utiles au choix du parcours — jamais de documents, de crédits ni de contenu.
exports.getPublicLevel = async (req, res) => {
  try {
    const key = req.params.level;
    if (!['facultes', 'options', 'specialites'].includes(key)) {
      return res.status(404).json({ status: 'error', message: 'Niveau inconnu.' });
    }
    const level = LEVELS[key];
    // $ne:false : un ancien document sans champ `actif` reste visible (seul un `actif: false` explicite le masque).
    const filter = { actif: { $ne: false } };
    if (level.parentField) {
      if (!req.query.parentId) return res.status(400).json({ status: 'error', message: 'parentId requis.' });
      filter[level.parentField] = req.query.parentId;
    }
    const items = await level.Model.find(filter).sort({ nom: 1 }).select('nom troncCommun master logoUrl').lean();
    res.status(200).json({ status: 'success', count: items.length, items });
  } catch (error) {
    res.status(400).json({ status: 'error', message: 'Requête invalide.' });
  }
};

exports.getLevel = async (req, res) => {
  try {
    const level = resolveLevel(req, res);
    if (!level) return;

    let filter = {};
    if (level.parentField && req.query.parentId) {
      filter[level.parentField] = req.query.parentId;
    }
    // 🟢 Un étudiant ne doit jamais voir une branche désactivée par le Super Admin.
    if (req.user.role === 'student') filter.actif = true;
    // 🟢 Master : un étudiant ne voit pas les UE propres à une autre spécialité (ni leur contenu).
    if (req.user.role === 'student' && req.params.level === 'matieres') Object.assign(filter, specialiteCondition(req.user) || {});
    if (req.user.role === 'student' && ['ecus', 'chapitres'].includes(req.params.level) && req.query.parentId) {
      const cond = specialiteCondition(req.user);
      if (cond && !(await Matiere.exists({ _id: req.query.parentId, ...cond }))) {
        return res.status(200).json({ status: 'success', count: 0, items: [] });
      }
    }

    // 🟢 Un étudiant ne liste la structure qu'à l'intérieur de son parcours et de son cycle.
    let guard = { ok: true };
    if (req.user.role === 'student') {
      guard = await guardStudentLevel(req.user, req.params.level, req.query.parentId);
      if (!guard.ok) return res.status(403).json({ status: 'error', message: guard.message });
    }

    let items = await level.Model.find(filter).sort({ nom: 1 });
    if (guard.keep) items = items.filter((i) => guard.keep(i));

    // Crédits calculés : par UE (somme de ses ECU) et par semestre (somme de ses UE).
    let out = items;
    if (req.params.level === 'matieres') {
      const map = await ueCreditsMap(items);
      out = items.map((i) => ({ ...i.toObject(), ...map.get(String(i._id)) }));
    } else if (req.params.level === 'semestres') {
      const map = await semestreCreditsMap(items.map((i) => i._id));
      const detail = await semestreSpecialiteCredits(items.map((i) => i._id));
      out = items.map((i) => ({ ...i.toObject(), creditsTotal: map.get(String(i._id)) || 0, ...(detail.get(String(i._id)) || {}) }));
    }
    res.status(200).json({ status: 'success', count: out.length, items: out });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// POST /api/hierarchy/:level — Body: { nom, parentId } (Super-Admin uniquement)
exports.createLevelItem = async (req, res) => {
  try {
    const level = resolveLevel(req, res);
    if (!level) return;

    const { nom, parentId } = req.body;
    if (!nom || !nom.trim()) {
      return res.status(400).json({ status: 'error', message: 'Le nom est requis.' });
    }
    if (level.parentField && !parentId) {
      return res.status(400).json({ status: 'error', message: 'parentId est requis pour ce niveau.' });
    }

    const payload = { nom: nom.trim() };
    const extras = pickExtras(req.params.level, req.body);
    if (extras.error) return res.status(400).json({ status: 'error', message: extras.error });
    Object.assign(payload, extras.values);
    if (level.parentField) {
      const parent = await LEVELS[level.parentLevel].Model.findById(parentId);
      if (!parent) return res.status(404).json({ status: 'error', message: 'Élément parent introuvable.' });
      payload[level.parentField] = parentId;
    }

    if (req.params.level === 'matieres' && req.body.specialites !== undefined) {
      const chk = await checkUeSpecialites(parentId, req.body.specialites);
      if (chk.error) return res.status(400).json({ status: 'error', message: chk.error });
      payload.specialites = chk.ids;
    }

    const item = await level.Model.create(payload);
    res.status(201).json({ status: 'success', message: 'Créé.', item });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({ status: 'error', message: 'Ce nom existe déjà à ce niveau.' });
    }
    if (error.name === 'ValidationError') return res.status(400).json({ status: 'error', message: Object.values(error.errors)[0].message });
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// PUT /api/hierarchy/:level/:id — Body: { nom?, + champs numériques du niveau } (Super-Admin uniquement)
exports.updateLevelItem = async (req, res) => {
  try {
    const level = resolveLevel(req, res);
    if (!level) return;

    const { nom } = req.body;
    if (nom !== undefined && (!nom || !nom.trim())) {
      return res.status(400).json({ status: 'error', message: 'Le nom ne peut pas être vide.' });
    }
    const extras = pickExtras(req.params.level, req.body);
    if (extras.error) return res.status(400).json({ status: 'error', message: extras.error });
    const hasSpec = req.params.level === 'matieres' && req.body.specialites !== undefined;
    if (nom === undefined && Object.keys(extras.values).length === 0 && !hasSpec) {
      return res.status(400).json({ status: 'error', message: 'Rien à modifier.' });
    }

    // save() (et non findByIdAndUpdate) : les validations du modèle s'appliquent
    // sur l'état final (ex. poids TD + Devoir = 100 % pour un ECU).
    const item = await level.Model.findById(req.params.id);
    if (!item) return res.status(404).json({ status: 'error', message: 'Élément introuvable.' });
    if (nom !== undefined) item.nom = nom.trim();
    Object.assign(item, extras.values);
    if (hasSpec) {
      const chk = await checkUeSpecialites(item.semestre, req.body.specialites);
      if (chk.error) return res.status(400).json({ status: 'error', message: chk.error });
      item.specialites = chk.ids;
    }
    await item.save();

    res.status(200).json({ status: 'success', message: 'Mis à jour.', item });
  } catch (error) {
    if (error.name === 'ValidationError') return res.status(400).json({ status: 'error', message: Object.values(error.errors)[0].message });
    if (error.code === 11000) {
      return res.status(400).json({ status: 'error', message: 'Ce nom existe déjà à ce niveau.' });
    }
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// PATCH /api/hierarchy/:level/:id/toggle — active/désactive (Super-Admin uniquement)
exports.toggleLevelItem = async (req, res) => {
  try {
    const level = resolveLevel(req, res);
    if (!level) return;

    const item = await level.Model.findById(req.params.id);
    if (!item) return res.status(404).json({ status: 'error', message: 'Élément introuvable.' });

    item.actif = !item.actif;
    await item.save();

    res.status(200).json({ status: 'success', message: item.actif ? 'Réactivé.' : 'Désactivé.', item });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// GET /api/hierarchy/flat/:level  (level: semestres | matieres | chapitres)
// Renvoie une liste plate avec un fil d'Ariane lisible — pratique pour un sélecteur
// dans un formulaire (créer un Plan, un Document, une Question) sans faire naviguer
// l'utilisateur niveau par niveau. Ne renvoie que les éléments actifs (et dont les
// parents le sont aussi), pour ne jamais proposer de rattacher du contenu neuf à
// une branche désactivée.
exports.getFlatList = async (req, res) => {
  try {
    const { level } = req.params;

    // 🟢 Un admin ne voit dans les sélecteurs que ses zones de travail (les étudiants
    // et le Super Admin ne sont pas restreints ici).
    const sets = req.user.role === 'admin' ? await zoneSetsFor(req) : null;

    if (level === 'semestres') {
      const semestres = await Semestre.find({ actif: true }).populate({
        path: 'niveau',
        match: { actif: true },
        populate: { path: 'option', match: { actif: true }, populate: { path: 'faculte', match: { actif: true } } }
      });
      const items = semestres
        .filter((s) => s.niveau && s.niveau.option && s.niveau.option.faculte)
        .filter((s) => !sets || sets.semestreIds.has(s._id.toString()))
        .map((s) => ({ _id: s._id, nom: s.nom, parentId: s.niveau._id, breadcrumb: fromSemestre(s) }));
      return res.status(200).json({ status: 'success', count: items.length, items });
    }

    if (level === 'matieres') {
      const matieres = await Matiere.find({ actif: true }).populate({
        path: 'semestre',
        match: { actif: true },
        populate: { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } }
      });
      const items = matieres
        .filter((m) => m.semestre)
        .filter((m) => !sets || sets.matiereIds.has(m._id.toString()))
        .map((m) => ({ _id: m._id, nom: m.nom, parentId: m.semestre._id, breadcrumb: fromMatiere(m) }));
      return res.status(200).json({ status: 'success', count: items.length, items });
    }

    if (level === 'chapitres') {
      const chapitres = await Chapitre.find({ actif: true }).populate({
        path: 'matiere',
        match: { actif: true },
        populate: { path: 'semestre', populate: { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } } }
      });
      const items = chapitres
        .filter((c) => c.matiere)
        .filter((c) => !sets || sets.matiereIds.has(c.matiere._id.toString()))
        .map((c) => ({ _id: c._id, nom: c.nom, parentId: c.matiere._id, breadcrumb: fromChapitre(c) }));
      return res.status(200).json({ status: 'success', count: items.length, items });
    }

    if (level === 'ecus') {
      const ecus = await Ecu.find({ actif: true }).populate({
        path: 'matiere',
        match: { actif: true },
        populate: { path: 'semestre', populate: { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } } }
      });
      const items = ecus
        .filter((e) => e.matiere)
        .filter((e) => !sets || sets.matiereIds.has(e.matiere._id.toString()))
        .map((e) => ({ _id: e._id, nom: e.nom, parentId: e.matiere._id, credits: e.credits, breadcrumb: fromEcu(e) }));
      return res.status(200).json({ status: 'success', count: items.length, items });
    }

    return res.status(404).json({ status: 'error', message: `Liste à plat non disponible pour "${level}".` });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// DELETE /api/hierarchy/:level/:id — refusé si des enfants existent encore dessous
exports.deleteLevelItem = async (req, res) => {
  try {
    const level = resolveLevel(req, res);
    if (!level) return;

    const childLevels = [level.childLevel, ...(level.otherChildren || [])].filter(Boolean);
    for (const childName of childLevels) {
      const ChildModel = LEVELS[childName].Model;
      const childField = LEVELS[childName].parentField;
      const childCount = await ChildModel.countDocuments({ [childField]: req.params.id });
      if (childCount > 0) {
        return res.status(400).json({
          status: 'error',
          message: `Impossible de supprimer : ${childCount} élément(s) existent encore en dessous. Désactive plutôt.`
        });
      }
    }

    if (req.params.level === 'specialites') {
      const used = (await Matiere.countDocuments({ specialites: req.params.id })) + (await User.countDocuments({ specialite: req.params.id }));
      if (used > 0) {
        return res.status(400).json({ status: 'error', message: `Impossible de supprimer : cette spécialité est utilisée (${used}). Désactive plutôt.` });
      }
    }

    const item = await level.Model.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ status: 'error', message: 'Élément introuvable.' });

    res.status(200).json({ status: 'success', message: 'Supprimé.' });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// PUT /api/hierarchy/facultes/:id/logo — multipart, champ 'file' (Super-Admin uniquement)
exports.uploadFaculteLogo = async (req, res) => {
  try {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({ status: 'error', message: "Upload indisponible : Cloudinary n'est pas configuré côté serveur." });
    }
    if (!req.file) {
      return res.status(400).json({ status: 'error', message: 'Aucune image reçue.' });
    }
    if (!looksLikeImage(req.file.buffer)) {
      return res.status(400).json({ status: 'error', message: "Le fichier n'est pas une image valide (PNG, JPEG ou WEBP)." });
    }
    const faculte = await Faculte.findById(req.params.id);
    if (!faculte) return res.status(404).json({ status: 'error', message: 'Faculté introuvable.' });

    const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
      folder: 'edukaya-logos',
      resource_type: 'image',
      transformation: [{ width: 400, height: 400, crop: 'limit' }],
    });
    faculte.logoUrl = uploaded.secure_url;
    await faculte.save();

    res.status(200).json({ status: 'success', message: 'Logo mis à jour.', item: faculte });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// DELETE /api/hierarchy/facultes/:id/logo — retire le logo (Super-Admin uniquement)
exports.removeFaculteLogo = async (req, res) => {
  try {
    const faculte = await Faculte.findByIdAndUpdate(req.params.id, { logoUrl: null }, { new: true });
    if (!faculte) return res.status(404).json({ status: 'error', message: 'Faculté introuvable.' });
    res.status(200).json({ status: 'success', message: 'Logo retiré.', item: faculte });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

exports._pickExtras = pickExtras; // exposé pour les tests
