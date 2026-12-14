const mongoose = require('mongoose');
const Faculte = require('../models/Faculte');
const Option = require('../models/Option');
const Niveau = require('../models/Niveau');
const Semestre = require('../models/Semestre');
const Matiere = require('../models/Matiere');
const { fromSemestre, fromMatiere } = require('./breadcrumb');

// 🟢 Zones de travail d'un admin : le Super Admin désigne des nœuds de la
// structure académique (faculté, option, niveau, semestre ou matière). Un nœud
// autorisé couvre tout ce qui se trouve en dessous. Un admin ne peut agir
// (documents, questions de révision, plans/abonnements) que dans ses zones.
// Le Super Admin n'est jamais restreint. Un admin sans zone n'a accès à rien.
const ZONE_LEVELS = ['facultes', 'options', 'niveaux', 'semestres', 'matieres'];

const MODELS = { facultes: Faculte, options: Option, niveaux: Niveau, semestres: Semestre, matieres: Matiere };

const unique = (arr) => Array.from(new Set(arr));
const ids = (docs) => docs.map((id) => id.toString());

// Développe les zones en ensembles d'identifiants de semestres et de matières.
// - semestreIds : semestres entièrement couverts (zone de niveau semestre ou au-dessus).
//   Une zone "matière" seule ne donne PAS le droit de gérer les plans du semestre entier.
// - matiereIds : toutes les matières couvertes (directement ou via un parent).
async function expandZones(zones) {
  const byLevel = Object.fromEntries(ZONE_LEVELS.map((l) => [l, []]));
  (zones || []).forEach((z) => {
    if (byLevel[z.level]) byLevel[z.level].push(String(z.ref));
  });

  const optionIds = byLevel.options.slice();
  if (byLevel.facultes.length) {
    optionIds.push(...ids(await Option.find({ faculte: { $in: byLevel.facultes } }).distinct('_id')));
  }

  const niveauIds = byLevel.niveaux.slice();
  if (optionIds.length) {
    niveauIds.push(...ids(await Niveau.find({ option: { $in: unique(optionIds) } }).distinct('_id')));
  }

  const semestreIds = byLevel.semestres.slice();
  if (niveauIds.length) {
    semestreIds.push(...ids(await Semestre.find({ niveau: { $in: unique(niveauIds) } }).distinct('_id')));
  }
  const semestreSet = unique(semestreIds);

  const matiereIds = byLevel.matieres.slice();
  if (semestreSet.length) {
    matiereIds.push(...ids(await Matiere.find({ semestre: { $in: semestreSet } }).distinct('_id')));
  }

  return { semestreIds: new Set(semestreSet), matiereIds: new Set(unique(matiereIds)) };
}

// null = aucune restriction (Super Admin). Mis en cache sur la requête.
async function zoneSetsFor(req) {
  if (req._zoneSets !== undefined) return req._zoneSets;
  req._zoneSets = req.user.role === 'super-admin' ? null : await expandZones(req.user.adminZones);
  return req._zoneSets;
}

async function canMatiere(req, matiereId) {
  const sets = await zoneSetsFor(req);
  return !sets || (matiereId != null && sets.matiereIds.has(String(matiereId)));
}

async function canSemestre(req, semestreId) {
  const sets = await zoneSetsFor(req);
  return !sets || (semestreId != null && sets.semestreIds.has(String(semestreId)));
}

// Filtre Mongo pour un champ "matiere" : undefined = pas de filtre à ajouter.
// `requested` = filtre explicite de la requête (?matiere=...), intersecté avec les zones.
async function matiereFilterFor(req, requested) {
  const sets = await zoneSetsFor(req);
  if (!sets) return requested || undefined;
  if (requested) return sets.matiereIds.has(String(requested)) ? requested : { $in: [] };
  return { $in: Array.from(sets.matiereIds) };
}

async function semestreFilterFor(req, requested) {
  const sets = await zoneSetsFor(req);
  if (!sets) return requested || undefined;
  if (requested) return sets.semestreIds.has(String(requested)) ? requested : { $in: [] };
  return { $in: Array.from(sets.semestreIds) };
}

const ZONE_FORBIDDEN_MESSAGE = 'Accès refusé : cet élément est en dehors de vos zones de travail.';

// Valide et nettoie une liste de zones reçue du client : [{ level, ref }].
// Lève une Error (message lisible) si un niveau est inconnu ou un nœud introuvable.
async function normalizeZones(input) {
  if (!Array.isArray(input)) throw new Error('zones doit être une liste.');
  const seen = new Set();
  const clean = [];
  for (const z of input) {
    const level = z && z.level;
    const ref = z && (z.ref || z.id);
    if (!ZONE_LEVELS.includes(level)) throw new Error(`Niveau de zone invalide : "${level}".`);
    if (!mongoose.Types.ObjectId.isValid(ref)) throw new Error('Identifiant de zone invalide.');
    const key = `${level}:${ref}`;
    if (seen.has(key)) continue;
    if (!(await MODELS[level].exists({ _id: ref }))) throw new Error('Une des zones choisies est introuvable (supprimée ?).');
    seen.add(key);
    clean.push({ level, ref });
  }
  return clean;
}

// Libellés lisibles (fil d'Ariane) pour l'affichage côté Super Admin.
async function describeZones(zones) {
  const out = [];
  for (const z of zones || []) {
    let label = '(élément supprimé)';
    try {
      if (z.level === 'facultes') {
        const f = await Faculte.findById(z.ref);
        if (f) label = f.nom;
      } else if (z.level === 'options') {
        const o = await Option.findById(z.ref).populate('faculte');
        if (o) label = [o.faculte?.nom, o.nom].filter(Boolean).join(' > ');
      } else if (z.level === 'niveaux') {
        const n = await Niveau.findById(z.ref).populate({ path: 'option', populate: { path: 'faculte' } });
        if (n) label = [n.option?.faculte?.nom, n.option?.nom, n.nom].filter(Boolean).join(' > ');
      } else if (z.level === 'semestres') {
        const s = await Semestre.findById(z.ref).populate({ path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } });
        if (s) label = fromSemestre(s);
      } else if (z.level === 'matieres') {
        const m = await Matiere.findById(z.ref).populate({ path: 'semestre', populate: { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } } });
        if (m) label = fromMatiere(m);
      }
    } catch (e) { /* libellé de secours conservé */ }
    out.push({ level: z.level, ref: String(z.ref), label });
  }
  return out;
}

module.exports = {
  ZONE_LEVELS, ZONE_FORBIDDEN_MESSAGE,
  expandZones, zoneSetsFor, canMatiere, canSemestre, matiereFilterFor, semestreFilterFor,
  normalizeZones, describeZones,
};
