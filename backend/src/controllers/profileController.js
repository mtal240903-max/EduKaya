const User = require('../models/User');
const Option = require('../models/Option');
const { publicUser } = require('../utils/publicUser');
const { profileState, NEXT_SEMESTER_MIN_DAYS, MAX_SEMESTRE } = require('../utils/academicAccess');

const DAY_MS = 24 * 60 * 60 * 1000;

// Valide { faculte, option, semestre } : l'option doit appartenir à la faculté, toutes deux actives.
async function validateParcours({ faculte, option, semestre }) {
  const n = Number(semestre);
  if (!faculte || !option) throw new Error('Choisis ta faculté et ton option.');
  if (!Number.isInteger(n) || n < 1 || n > MAX_SEMESTRE) throw new Error(`Le semestre doit être un nombre entier entre 1 et ${MAX_SEMESTRE}.`);
  const opt = await Option.findById(option).populate('faculte');
  if (!opt || !opt.actif || !opt.faculte || !opt.faculte.actif || String(opt.faculte._id) !== String(faculte)) {
    throw new Error("Cette option n'existe pas dans la faculté choisie.");
  }
  return { faculte: opt.faculte._id, option: opt._id, semestreActuel: n };
}

const loadPublic = async (id) => publicUser(await User.findById(id).populate('faculte', 'nom').populate('option', 'nom'));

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
    if (user.semestreActuel >= MAX_SEMESTRE) {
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

exports._validateParcours = validateParcours;
exports._loadPublic = loadPublic;
