const mongoose = require('mongoose');

const optionSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  faculte: { type: mongoose.Schema.Types.ObjectId, ref: 'Faculte', required: true },
  // 🟢 Option « Tronc commun » : toujours ouverte aux étudiants de la faculté,
  // en plus de leur propre option (ex. Licence 1 commune à toutes les options).
  troncCommun: { type: Boolean, default: false },
  // 🟢 Option de Master : autre cycle, les semestres recommencent à S1 (S1 à S4). Elle n'ouvre PAS le tronc commun de Licence.
  master: { type: Boolean, default: false },
  actif: { type: Boolean, default: true }
}, {
  timestamps: true
});

optionSchema.index({ nom: 1, faculte: 1 }, { unique: true });

module.exports = mongoose.model('Option', optionSchema);
