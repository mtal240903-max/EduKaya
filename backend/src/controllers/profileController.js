const User = require('../models/User');
const Option = require('../models/Option');
const Specialite = require('../models/Specialite');
const { publicUser } = require('../utils/publicUser');
const { parcoursQuota, isParcoursChange } = require('../utils/parcoursChange');
const { profileState, NEXT_SEMESTER_MIN_DAYS, MAX_SEMESTRE, maxSemestreFor } = require('../utils/academicAccess');

const DAY_MS = 24 * 60 * 60 * 1000;

// Valide { faculte, option, semestre } : l'option doit appartenir à la faculté, toutes deux actives.
async function validateParcours({ faculte, option, semestre, specialite }) {
  const n = Number(semestre);
  if (!faculte || !option) throw new Error('Choisis ta faculté et ton option.');
  if (!Number.isInteger(n) || n < 1 || n > MAX_SEMESTRE) throw new Error(`Le semestre doit être un nombre entier entre 1 et ${MAX_SEMESTRE}.`);
  const opt = await Option.findById(option).populate('faculte');
  if (!opt || !opt.actif || !opt.faculte || !opt.faculte.actif || String(opt.faculte._id) !== String(faculte)) {
    throw new Error("Cette option n'existe pas dans la faculté choisie.");
  }
  const max = maxSemestreFor(opt);
  if (n > max) throw new Error(`Cette option va de S1 à S${max} : le semestre doit être compris entre 1 et ${max}.`);
  // 🟢 Master : si l'option a des spécialités, l'étudiant doit en choisir une (de CETTE option).
  const specs = await Specialite.find({ option: opt._id, actif: true }).select('_id').lean();
  let specId = null;
  if (specs.length) {
    if (!specialite) throw new Error('Choisis ta spécialité.');
    if (!specs.some((s) => String(s._id) === String(specialite))) throw new Error("Cette spécialité n'existe pas dans l'option choisie.");
    specId = specialite;
  }
  return { faculte: opt.faculte._id, option: opt._id, specialite: specId, semestreActuel: n };
}

const loadPublic = async (id) => publicUser(await User.findById(id).populate('faculte', 'nom').populate('option', 'nom').populate('specialite', 'nom'));

// PUT /api/auth/me/academic — PREMIER choix du parcours (une seule fois).
// Body: { faculte, option, semestre }
exports.setAcademic = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({ status: 'error', message: 'Réservé aux comptes étudiants.' });
    }
    if (req.user.faculte && req.user.option && req.user.semestreActuel) {
      return res.status(403).json({
        status: 'error',
        message: 'Ton parcours est déjà enregistré. Pour le modifier, demande à un administrateur.'
      });
    }
    const parcours = await validateParcours(req.body);
    await User.findByIdAndUpdate(req.user.id, { ...parcours, semestreChangeLe: new Date() });
    res.status(200).json({ status: 'success', message: 'Parcours enregistré.', user: await loadPublic(req.user.id) });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// POST /api/auth/me/next-semester — passe au semestre suivant, au plus une fois par période de 4 mois.
exports.nextSemester = async (req, res) => {
  try {
    const user = req.user;
    if (profileState(user) !== 'complete' || user.role !== 'student') {
      return res.status(400).json({ status: 'error', message: "Choisis d'abord ton parcours." });
    }
    const opt = await Option.findById(user.option).select('master').lean();
    if (user.semestreActuel >= maxSemestreFor(opt)) {
      return res.status(400).json({ status: 'error', message: 'Tu es déjà au dernier semestre.' });
    }
    if (user.semestreChangeLe) {
      const nextAllowed = new Date(new Date(user.semestreChangeLe).getTime() + NEXT_SEMESTER_MIN_DAYS * DAY_MS);
      if (nextAllowed > new Date()) {
        return res.status(429).json({
          status: 'error',
          message: `Tu pourras passer au semestre suivant à partir du ${nextAllowed.toLocaleDateString('fr-FR')}. Une erreur de choix ? Demande à un administrateur.`,
          disponibleLe: nextAllowed
        });
      }
    }
    await User.findByIdAndUpdate(req.user.id, { semestreActuel: user.semestreActuel + 1, semestreChangeLe: new Date() });
    res.status(200).json({ status: 'success', message: `Tu es maintenant en semestre ${user.semestreActuel + 1}.`, user: await loadPublic(req.user.id) });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

// PUT /api/auth/me/parcours — l'étudiant CHANGE de faculté, de cycle (Licence/Master), d'option ou de spécialité.
// Limité : PARCOURS_CHANGE_MAX changements par PARCOURS_CHANGE_DAYS jours. Body: { faculte, option, specialite?, semestre }
exports.changeParcours = async (req, res) => {
  try {
    const user = req.user;
    if (user.role !== 'student') return res.status(403).json({ status: 'error', message: 'Réservé aux comptes étudiants.' });
    if (profileState(user) !== 'complete') {
      return res.status(400).json({ status: 'error', message: "Choisis d'abord ton parcours." });
    }
    const nouveau = await validateParcours(req.body);
    if (!isParcoursChange(user, nouveau)) {
      return res.status(400).json({
        status: 'error',
        message: 'Ta faculté, ton option et ta spécialité sont inchangées. Pour avancer, utilise « Passer au semestre suivant ».'
      });
    }
    // Un ancien choix « Tronc commun » n'est pas un vrai parcours : le corriger ne consomme pas de changement.
    const ancienne = await Option.findById(user.option).select('troncCommun').lean();
    const gratuit = !!(ancienne && ancienne.troncCommun);
    const quota = parcoursQuota(user);
    if (!gratuit && quota.restants <= 0) {
      return res.status(429).json({
        status: 'error',
        message: `Tu as déjà changé ${quota.max} fois de parcours sur les ${Math.round(quota.windowDays / 30)} derniers mois. Prochain changement possible le ${quota.prochainLe ? quota.prochainLe.toLocaleDateString('fr-FR') : 'plus tard'}. Une erreur ? Demande à un administrateur.`,
        disponibleLe: quota.prochainLe
      });
    }
    const avant = { faculte: user.faculte, option: user.option, specialite: user.specialite, semestreActuel: user.semestreActuel };
    const maintenant = new Date();
    const update = { ...nouveau, semestreChangeLe: maintenant };
    if (!gratuit) update.$push = { parcoursChanges: { le: maintenant, avant, apres: nouveau } };
    await User.findByIdAndUpdate(user.id, update);
    res.status(200).json({ status: 'success', message: 'Parcours modifié.', user: await loadPublic(user.id) });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

exports._validateParcours = validateParcours;
exports._loadPublic = loadPublic;
