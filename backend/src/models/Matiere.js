const mongoose = require('mongoose');

const matiereSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  semestre: { type: mongoose.Schema.Types.ObjectId, ref: 'Semestre', required: true },
  // 🟢 Crédits propres de l'UE : utilisés SEULEMENT si l'UE n'a aucun ECU.
  // Dès qu'elle a des ECU, ses crédits = somme des crédits de ses ECU.
  credits: { type: Number, min: 0, default: 0 },
  // 🟢 Vide = UE commune à toute l'option. Sinon : visible seulement pour ces spécialités (Master).
  specialites: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Specialite' }],
  actif: { type: Boolean, default: true }
}, {
  timestamps: true
});

matiereSchema.index({ nom: 1, semestre: 1 }, { unique: true });

module.exports = mongoose.model('Matiere', matiereSchema);
