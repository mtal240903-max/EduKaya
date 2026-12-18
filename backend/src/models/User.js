const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  niveau: { type: String, default: 'Licence 3' },
  filiere: { type: String, default: 'Sciences et Techniques de Production Animale' },
  avatarUrl: { type: String }, // photo de profil (Cloudinary), optionnelle

  // 🟢 Ajout du rôle 'super-admin' en plus de 'student' et 'admin'
  role: { type: String, enum: ['student', 'admin', 'super-admin'], default: 'student' },

  // 🟢 Périmètres d'un administrateur spécialisé. Ignoré si role === 'super-admin'
  // (le Super Admin a tout, par définition). Un 'admin' fraîchement créé/promu
  // démarre avec [] tant qu'un Super Admin ne lui attribue pas de scope.
  adminScopes: {
    type: [String],
    enum: ['bibliotheque', 'revision', 'utilisateurs', 'abonnements'],
    default: []
  },

  // 🟢 Parcours académique de l'étudiant : choisi une fois, puis modifiable seulement
  // via « passer au semestre suivant » (limité) ou par un admin. Il détermine ce qu'il peut ouvrir.
  faculte: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculte', default: null },
  option: { type: mongoose.Schema.Types.ObjectId, ref: 'Option', default: null },
  specialite: { type: mongoose.Schema.Types.ObjectId, ref: 'Specialite', default: null }, // Master seulement
  semestreActuel: { type: Number, min: 1, max: 12, default: null },
  semestreChangeLe: { type: Date, default: null }, // dernier choix / passage au semestre suivant
  // Changements de faculté / cycle / option / spécialité faits PAR l'étudiant (limités : voir utils/parcoursChange.js).
  // Ses notes de bulletin ne sont jamais supprimées : elles redeviennent visibles s'il revient dans l'ancien parcours.
  parcoursChanges: {
    type: [{ _id: false, le: { type: Date, required: true }, avant: { type: Object }, apres: { type: Object } }],
    default: [],
  },

  // 🟢 Zones de travail d'un administrateur : nœuds de la structure académique
  // (faculté, option, niveau, semestre ou matière) où il a le droit d'agir.
  // Un nœud couvre tout ce qui est en dessous. Vide = aucune zone = aucune action
  // sur les contenus. Ignoré pour le Super Admin. Voir utils/adminZones.js.
  adminZones: {
    type: [{
      _id: false,
      level: { type: String, enum: ['facultes', 'options', 'niveaux', 'semestres', 'matieres'], required: true },
      ref: { type: mongoose.Schema.Types.ObjectId, required: true }
    }],
    default: []
  },

  // 🟢 Modération : permet de suspendre un compte sans le supprimer
  banni: { type: Boolean, default: false },

  // Tableau des documents favoris pour la bibliothèque
  favoris: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Document'
  }],
  refreshToken: { type: String }
}, {
  timestamps: true
});

module.exports = mongoose.model('User', userSchema);
