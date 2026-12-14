const mongoose = require('mongoose');

// 🟢 ECU = Élément Constitutif d'une UE. Dans l'app, une « UE » est le modèle
// Matiere existant (renommé à l'affichage seulement : aucune donnée à migrer).
// L'ECU porte les crédits et les pondérations du bulletin ; le crédit d'une UE
// est la somme des crédits de ses ECU. Les documents/questions peuvent, en plus
// de leur UE, être rangés dans un ECU (facultatif).
const ecuSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  matiere: { type: mongoose.Schema.Types.ObjectId, ref: 'Matiere', required: true },
  credits: { type: Number, required: true, min: 0, default: 1 },
  // Pondération par défaut de la moyenne de l'ECU (l'étudiant peut l'ajuster dans son bulletin).
  poidsTD: { type: Number, min: 0, max: 100, default: 40 },
  poidsDevoir: { type: Number, min: 0, max: 100, default: 60 },
  actif: { type: Boolean, default: true }
}, {
  timestamps: true
});

ecuSchema.index({ nom: 1, matiere: 1 }, { unique: true });

ecuSchema.pre('validate', function () {
  if (Math.abs((this.poidsTD + this.poidsDevoir) - 100) > 1e-9) {
    this.invalidate('poidsDevoir', 'Les pondérations TD et Devoir doivent faire 100 % au total.');
  }
});

module.exports = mongoose.model('Ecu', ecuSchema);
