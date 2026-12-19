const Option = require('../models/Option');
const Niveau = require('../models/Niveau');
const Semestre = require('../models/Semestre');

// 🟢 Règles d'accès selon le parcours de l'étudiant (faculté, option, semestre actuel) :
//  - il VOIT toutes les facultés, mais n'ENTRE que dans la sienne ;
//  - dans sa faculté : son option + les options « Tronc commun » ;
//  - semestres : son semestre actuel, tous les précédents, et UN seul semestre devant lui ;
//  - l'abonnement (accessControl.js) s'applique ensuite par-dessus, semestre par semestre.
//
// Trois états de profil :
//  - 'complete' : faculté + option + semestre choisis → règles ci-dessus ;
//  - 'legacy'   : compte créé AVANT la mise en place des règles, profil pas encore choisi
//                 → aucune restriction académique (il garde son accès actuel) ;
//  - 'required' : compte récent sans parcours → n'accède à rien tant qu'il ne l'a pas choisi.
const RULES_START = new Date(process.env.ACADEMIC_RULES_START || '2026-12-15T00:00:00Z');
const NEXT_SEMESTER_MIN_DAYS = 120; // un passage au semestre suivant par période de quatre mois
const MAX_SEMESTRE = 12;
const MAX_SEMESTRE_LICENCE = 6; // Licence : S1 à S6
const MAX_SEMESTRE_MASTER = 4;  // Master : autre cycle, S1 à S4
const maxSemestreFor = (option) => (option && option.master ? MAX_SEMESTRE_MASTER : MAX_SEMESTRE_LICENCE);

// 🟢 Condition Mongo sur Matiere : un étudiant (profil choisi) voit les UE communes
// (specialites vide) + celles de SA spécialité. null = aucune restriction.
function specialiteCondition(user) {
  if (!user || user.role !== 'student' || profileState(user) !== 'complete') return null;
  const spec = user.specialite && user.specialite._id ? user.specialite._id : user.specialite;
  const or = [{ specialites: { $exists: false } }, { specialites: { $size: 0 } }];
  if (spec) or.push({ specialites: spec });
  return { $or: or };
}

const idStr = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

function profileState(user) {
  if (!user || user.role !== 'student') return 'complete';
  if (user.faculte && user.option && user.semestreActuel) return 'complete';
  const created = user.createdAt ? new Date(user.createdAt) : new Date(0);
  return created < RULES_START ? 'legacy' : 'required';
}

// Un semestre est ouvert s'il n'est pas plus de 1 cran au-delà du semestre actuel.
// Un semestre dont le numéro n'est pas encore défini par le Super Admin reste ouvert
// (la restriction par faculté/option s'applique quand même).
function semestreWithinWindow(numero, semestreActuel) {
  if (numero == null) return true;
  return numero <= semestreActuel + 1;
}

// 🟢 Le CYCLE est porté par le niveau (donc par ses semestres), pas seulement par l'option :
// un niveau est « de Master » s'il est coché Master, si son nom commence par « Master », ou
// s'il est rangé sous une option de Master. Un étudiant de Licence ne voit jamais ces niveaux.
const nameLooksMaster = (nom) => /^\s*master\b/i.test(nom || '');
const niveauIsMaster = (niveau) => !!(niveau && (niveau.master || nameLooksMaster(niveau.nom)));

async function userIsMaster(user) {
  const own = await Option.findById(idStr(user.option)).select('master').lean();
  return !!(own && own.master);
}

// Le niveau appartient-il au cycle de l'étudiant ? (étudiant de Master : tout son option, qui est de Master.)
function niveauMatchesCycle(niveau, userMaster) {
  return userMaster ? true : !niveauIsMaster(niveau);
}

// Options accessibles dans la faculté de l'étudiant : la sienne + les « tronc commun ».
async function allowedOptionIds(user) {
  // Un étudiant de Master (autre cycle) n'a pas le tronc commun de Licence : seulement son option.
  const own = await Option.findById(idStr(user.option)).select('master').lean();
  if (own && own.master) return [idStr(user.option)];
  const troncs = await Option.find({ faculte: user.faculte, troncCommun: true, master: { $ne: true }, actif: true }).distinct('_id');
  return Array.from(new Set([idStr(user.option), ...troncs.map(String)]));
}

// null = pas de restriction académique ; sinon l'ensemble des semestres autorisés.
async function getAcademicSemestreIds(user) {
  const state = profileState(user);
  if (state === 'legacy') return null;
  if (state === 'required') return new Set();
  if (user.role !== 'student') return null;

  const optionIds = await allowedOptionIds(user);
  const master = await userIsMaster(user);
  const niveaux = await Niveau.find({ option: { $in: optionIds }, actif: true }).select('nom master option').lean();
  const niveauIds = niveaux.filter((n) => niveauMatchesCycle(n, master)).map((n) => n._id);
  const semestres = await Semestre.find({ niveau: { $in: niveauIds }, actif: true }).select('numero').lean();
  return new Set(semestres.filter((s) => semestreWithinWindow(s.numero, user.semestreActuel)).map((s) => String(s._id)));
}

// Peut-il ENTRER dans ce niveau de la navigation ? (facultes/options seulement : les niveaux
// et semestres découlent de l'option.) Renvoie { ok, message }.
async function canBrowseChildren(user, levelName, parentId) {
  if (!user || user.role !== 'student') return { ok: true };
  const state = profileState(user);
  if (state === 'legacy') return { ok: true };
  if (state === 'required') return { ok: false, message: 'Choisis d’abord ta faculté, ton option et ton semestre.' };

  if (levelName === 'options') {
    return String(parentId) === idStr(user.faculte)
      ? { ok: true }
      : { ok: false, message: 'Cette faculté n’est pas la tienne.' };
  }
  if (levelName === 'niveaux') {
    const optionIds = await allowedOptionIds(user);
    return optionIds.includes(String(parentId))
      ? { ok: true }
      : { ok: false, message: 'Cette option n’est pas la tienne.' };
  }
  if (levelName === 'semestres') {
    const niveau = await Niveau.findById(parentId).select('option nom master').lean();
    const optionIds = await allowedOptionIds(user);
    return niveau && optionIds.includes(String(niveau.option)) && niveauMatchesCycle(niveau, await userIsMaster(user))
      ? { ok: true }
      : { ok: false, message: 'Ce niveau ne fait pas partie de ton parcours.' };
  }
  return { ok: true };
}

// 🟢 GET /api/hierarchy/:level pour un ÉTUDIANT : même périmètre que la navigation de la bibliothèque.
// facultes / options / specialites restent libres (choix du parcours) ; les niveaux, semestres, UE, ECU
// et chapitres ne sont listés que dans son parcours et son cycle.
// Renvoie { ok, message?, filter?, keep? } : `filter` à fusionner dans la requête, `keep(item)` filtre le résultat.
async function guardStudentLevel(user, levelName, parentId) {
  if (!['niveaux', 'semestres', 'matieres', 'ecus', 'chapitres'].includes(levelName)) return { ok: true };
  if (profileState(user) === 'legacy') return { ok: true };
  if (!parentId) return { ok: false, message: 'parentId est requis.' };
  if (levelName === 'niveaux' || levelName === 'semestres') {
    const gate = await canBrowseChildren(user, levelName, parentId);
    if (!gate.ok) return gate;
    if (levelName === 'niveaux') {
      const master = await userIsMaster(user);
      return { ok: true, keep: (n) => niveauMatchesCycle(n, master) };
    }
  }
  const allowed = await getAcademicSemestreIds(user); // null = pas de restriction, sinon Set d'identifiants
  if (levelName === 'semestres') return { ok: true, keep: (s) => !allowed || allowed.has(String(s._id)) };
  const Matiere = require('../models/Matiere');
  const semestreId = levelName === 'matieres'
    ? String(parentId)
    : String(((await Matiere.findById(parentId).select('semestre').lean()) || {}).semestre || '');
  if (allowed && !allowed.has(semestreId)) return { ok: false, message: 'Ce contenu ne fait pas partie de ton parcours.' };
  return { ok: true };
}

module.exports = {
  RULES_START, NEXT_SEMESTER_MIN_DAYS, MAX_SEMESTRE, maxSemestreFor, specialiteCondition,
  profileState, semestreWithinWindow, allowedOptionIds, getAcademicSemestreIds, canBrowseChildren,
  niveauIsMaster, niveauMatchesCycle, userIsMaster, guardStudentLevel,
};
