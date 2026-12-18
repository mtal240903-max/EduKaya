// Limite des changements de parcours (faculté, cycle, option, spécialité) faits par l'étudiant lui-même.
// Réglable sur Render : PARCOURS_CHANGE_MAX (défaut 2) par période de PARCOURS_CHANGE_DAYS jours (défaut 365).
// Le passage au semestre suivant a sa propre règle (profileController.nextSemester) ;
// une correction faite par un administrateur ne compte pas.
const DAY_MS = 24 * 60 * 60 * 1000;

const num = (v, dflt) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt; };
const maxChanges = () => num(process.env.PARCOURS_CHANGE_MAX, 2);
const windowDays = () => Math.max(1, num(process.env.PARCOURS_CHANGE_DAYS, 365));

// → { max, windowDays, utilises, restants, prochainLe }  (prochainLe = date où une place se libère, sinon null)
function parcoursQuota(user, now = new Date()) {
  const max = maxChanges();
  const days = windowDays();
  const since = new Date(now.getTime() - days * DAY_MS);
  const recents = (user.parcoursChanges || [])
    .map((c) => new Date(c.le))
    .filter((d) => d > since)
    .sort((a, b) => a - b);
  const restants = Math.max(0, max - recents.length);
  const prochainLe = restants === 0 && recents.length ? new Date(recents[recents.length - max >= 0 ? recents.length - max : 0].getTime() + days * DAY_MS) : null;
  return { max, windowDays: days, utilises: recents.length, restants, prochainLe };
}

const same = (a, b) => String(a && a._id ? a._id : a || '') === String(b && b._id ? b._id : b || '');

// Le nouveau parcours change-t-il la faculté, l'option (donc le cycle) ou la spécialité ?
function isParcoursChange(user, nouveau) {
  return !same(user.faculte, nouveau.faculte) || !same(user.option, nouveau.option) || !same(user.specialite, nouveau.specialite);
}

module.exports = { parcoursQuota, isParcoursChange };
