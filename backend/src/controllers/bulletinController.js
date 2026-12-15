const mongoose = require('mongoose');
const Semestre = require('../models/Semestre');
const Matiere = require('../models/Matiere');
const Ecu = require('../models/Ecu');
const Faculte = require('../models/Faculte');
const Bulletin = require('../models/Bulletin');
const { profileState, getAcademicSemestreIds, specialiteCondition } = require('../utils/academicAccess');
const { computeBulletin } = require('../utils/bulletinCalc');
const { buildBulletinPdf } = require('../utils/bulletinPdf');

// 🔒 Toutes les routes du bulletin n'utilisent QUE req.user.id : un étudiant ne peut
// jamais lire ni écrire le carnet d'un autre, et aucun rôle admin n'y a accès.
const SEMESTRE_POPULATE = { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } };

// Étudiant avec parcours complet uniquement. Renvoie true si la requête peut continuer.
function requireStudentProfile(req, res) {
  if (req.user.role !== 'student') {
    res.status(403).json({ status: 'error', message: 'Le bulletin est réservé aux comptes étudiants.' });
    return false;
  }
  if (profileState(req.user) !== 'complete') {
    res.status(403).json({ status: 'error', message: "Choisis d'abord ta faculté, ton option et ton semestre (Profil › Mon parcours)." });
    return false;
  }
  return true;
}

// Le semestre doit faire partie du parcours de l'étudiant (son option + tronc commun).
// Pas de condition d'abonnement : le bulletin est un outil personnel gratuit.
async function loadAllowedSemestre(req, res) {
  const id = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(404).json({ status: 'error', message: 'Semestre introuvable.' });
    return null;
  }
  const allowed = await getAcademicSemestreIds(req.user);
  const semestre = await Semestre.findById(id).populate(SEMESTRE_POPULATE);
  if (!semestre || !semestre.actif || (allowed && !allowed.has(String(semestre._id)))) {
    res.status(404).json({ status: 'error', message: 'Semestre introuvable.' });
    return null;
  }
  return semestre;
}

// Tableau du semestre : UE actives, avec leurs ECU actifs (ou l'UE elle-même si elle n'a aucun ECU).
async function loadTable(semestreId, user) {
  // 🟢 Master : UE communes + celles de SA spécialité seulement.
  const ues = await Matiere.find({ semestre: semestreId, actif: true, ...(specialiteCondition(user) || {}) }).sort({ _id: 1 });
  const ecus = ues.length ? await Ecu.find({ matiere: { $in: ues.map((u) => u._id) }, actif: true }).sort({ _id: 1 }) : [];
  return ues.map((ue) => {
    const mine = ecus.filter((e) => String(e.matiere) === String(ue._id));
    const items = mine.length
      ? mine.map((e) => ({ cle: `ecu:${e._id}`, nom: e.nom, credits: e.credits, poidsTD: e.poidsTD, poidsDevoir: e.poidsDevoir }))
      : [{ cle: `ue:${ue._id}`, nom: ue.nom, credits: ue.credits || 0, poidsTD: 40, poidsDevoir: 60 }];
    return { _id: ue._id, nom: ue.nom, items };
  });
}

async function buildPayload(req, semestre) {
  const [table, faculte, bulletin] = await Promise.all([
    loadTable(semestre._id, req.user),
    Faculte.findById(req.user.faculte).select('nom seuilValidation'),
    Bulletin.findOne({ user: req.user.id, semestre: semestre._id }),
  ]);
  const seuil = faculte?.seuilValidation ?? 10;
  const notesMap = {};
  (bulletin?.notes || []).forEach((n) => { notesMap[n.cle] = n.toObject ? n.toObject() : n; });
  const calc = computeBulletin(table, notesMap, seuil);
  return { table, calc, seuil, faculte, notesMap };
}

const semestreInfo = (s) => ({
  _id: s._id,
  nom: s.nom,
  numero: s.numero || null,
  niveauNom: s.niveau?.nom || '',
  optionNom: s.niveau?.option?.nom || '',
});

// GET /api/bulletin/semestres — semestres du parcours, dans l'ordre
exports.listSemestres = async (req, res) => {
  try {
    if (!requireStudentProfile(req, res)) return;
    const allowed = await getAcademicSemestreIds(req.user);
    const semestres = await Semestre.find({ _id: { $in: Array.from(allowed) }, actif: true }).populate(SEMESTRE_POPULATE);
    const list = semestres
      .filter((s) => s.niveau && s.niveau.option)
      .sort((a, b) => (a.numero ?? 99) - (b.numero ?? 99) || a.nom.localeCompare(b.nom))
      .map((s) => ({ ...semestreInfo(s), courant: s.numero === req.user.semestreActuel }));
    res.status(200).json({ status: 'success', count: list.length, semestres: list });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// GET /api/bulletin/semestres/:id — tableau + notes de l'étudiant + résultats calculés
exports.getBulletin = async (req, res) => {
  try {
    if (!requireStudentProfile(req, res)) return;
    const semestre = await loadAllowedSemestre(req, res);
    if (!semestre) return;
    const { table, calc, seuil, notesMap } = await buildPayload(req, semestre);
    res.status(200).json({ status: 'success', semestre: semestreInfo(semestre), seuil, ues: table, notes: notesMap, calc });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

const toNote = (v, label) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  if (Number.isNaN(n) || n < 0 || n > 20) throw new Error(`${label} : une note est comprise entre 0 et 20.`);
  return n;
};

// PUT /api/bulletin/semestres/:id/notes — Body: { notes: [{ cle, td, devoir, poidsTD?, poidsDevoir? }] }
// Remplace TOUTES les notes de ce semestre pour cet étudiant.
exports.saveNotes = async (req, res) => {
  try {
    if (!requireStudentProfile(req, res)) return;
    const semestre = await loadAllowedSemestre(req, res);
    if (!semestre) return;
    if (!Array.isArray(req.body.notes)) {
      return res.status(400).json({ status: 'error', message: 'notes doit être une liste.' });
    }

    const table = await loadTable(semestre._id, req.user);
    const validKeys = new Set(table.flatMap((u) => u.items.map((i) => i.cle)));
    const seen = new Set();
    const clean = [];
    for (const n of req.body.notes) {
      if (!n || !validKeys.has(n.cle)) throw new Error('Une ligne ne fait pas partie de ce semestre.');
      if (seen.has(n.cle)) continue;
      seen.add(n.cle);
      const td = toNote(n.td, 'Note TD');
      const devoir = toNote(n.devoir, 'Note Devoir');
      let poidsTD = null; let poidsDevoir = null;
      if (n.poidsTD !== undefined && n.poidsTD !== null && n.poidsTD !== '') {
        poidsTD = Number(n.poidsTD);
        poidsDevoir = n.poidsDevoir !== undefined && n.poidsDevoir !== null && n.poidsDevoir !== '' ? Number(n.poidsDevoir) : 100 - poidsTD;
        if ([poidsTD, poidsDevoir].some((p) => Number.isNaN(p) || p < 0 || p > 100) || Math.abs(poidsTD + poidsDevoir - 100) > 1e-9) {
          throw new Error('Les pondérations TD et Devoir doivent faire 100 % au total.');
        }
      }
      if (td === null && devoir === null && poidsTD === null) continue; // ligne vide : rien à enregistrer
      clean.push({ cle: n.cle, td, devoir, poidsTD, poidsDevoir });
    }

    await Bulletin.findOneAndUpdate(
      { user: req.user.id, semestre: semestre._id },
      { $set: { notes: clean } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const { calc, seuil, notesMap } = await buildPayload(req, semestre);
    res.status(200).json({ status: 'success', message: 'Notes enregistrées.', seuil, notes: notesMap, calc });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// GET /api/bulletin/semestres/:id/pdf — PDF du bulletin de CET étudiant
exports.getPdf = async (req, res) => {
  try {
    if (!requireStudentProfile(req, res)) return;
    const semestre = await loadAllowedSemestre(req, res);
    if (!semestre) return;
    const { table, calc, faculte } = await buildPayload(req, semestre);
    const pdf = await buildBulletinPdf({
      titre: `${semestre.niveau?.nom || ''} ${semestre.niveau?.option?.nom || ''}`.trim(),
      semestreNumero: semestre.numero,
      semestreNom: semestre.nom,
      etudiant: req.user.nom,
      faculte: faculte?.nom,
      calc,
      ues: table,
    });
    const filename = `bulletin-semestre-${semestre.numero || semestre.nom}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store', // données personnelles : jamais mises en cache
    });
    res.status(200).send(pdf);
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};
