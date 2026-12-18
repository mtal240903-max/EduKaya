const { profileState } = require('./academicAccess');
const { parcoursQuota } = require('./parcoursChange');

// 🟢 On renvoie `_id` (comme tout le reste de l'app) plutôt que `id`.
// Les champs faculte/option peuvent être des ObjectId ou des documents peuplés
// (nom) : les deux cas sont gérés pour afficher « Mon parcours » sans appel en plus.
const refId = (v) => (v && v._id ? v._id : v || null);
const refNom = (v) => (v && v.nom ? v.nom : null);

const publicUser = (user) => ({
  _id: user._id,
  nom: user.nom,
  email: user.email,
  niveau: user.niveau,
  filiere: user.filiere,
  avatarUrl: user.avatarUrl || null,
  role: user.role,
  adminScopes: user.adminScopes || [],
  banni: user.banni,
  // Parcours académique (étudiants)
  faculte: refId(user.faculte),
  faculteNom: refNom(user.faculte),
  option: refId(user.option),
  optionNom: refNom(user.option),
  specialite: refId(user.specialite),
  specialiteNom: refNom(user.specialite),
  semestreActuel: user.semestreActuel || null,
  semestreChangeLe: user.semestreChangeLe || null,
  // 'complete' | 'legacy' (ancien compte, pas encore choisi) | 'required' (à choisir obligatoirement)
  profil: profileState(user),
  // Changements de parcours restants (ex. 2 par 12 mois)
  quotaParcours: user.role === 'student' ? parcoursQuota(user) : null,
});

module.exports = { publicUser };
