const mongoose = require('mongoose');

// 🟢 Carnet de notes PERSONNEL d'un étudiant pour un semestre. Toujours lu et écrit
// avec l'identifiant de la personne connectée (jamais celui envoyé par l'app) :
// aucune route ne permet à un autre compte — admin compris — de le lire.
// Chaque ligne correspond à un ECU (cle = "ecu:<id>") ou, pour une UE sans ECU,
// à l'UE elle-même (cle = "ue:<id>").
const noteSchema = new mongoose.Schema({
  cle: { type: String, required: true },
  td: { type: Number, min: 0, max: 20, default: null },
  devoir: { type: Number, min: 0, max: 20, default: null },
  // Pondération ajustée par l'étudiant (sinon celle de l'ECU est utilisée)
  poidsTD: { type: Number, min: 0, max: 100, default: null },
  poidsDevoir: { type: Number, min: 0, max: 100, default: null },
}, { _id: false });

const bulletinSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  semestre: { type: mongoose.Schema.Types.ObjectId, ref: 'Semestre', required: true },
  notes: { type: [noteSchema], default: [] },
}, { timestamps: true });

bulletinSchema.index({ user: 1, semestre: 1 }, { unique: true });

module.exports = mongoose.model('Bulletin', bulletinSchema);
