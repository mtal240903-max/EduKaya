const mongoose = require('mongoose');

// 🟢 Spécialité d'une option de Master (ex. un Master a plusieurs spécialités).
// Les UE communes à l'option n'ont aucune spécialité ; une UE propre à une ou
// plusieurs spécialités les liste dans Matiere.specialites.
const specialiteSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  option: { type: mongoose.Schema.Types.ObjectId, ref: 'Option', required: true },
  actif: { type: Boolean, default: true }
}, { timestamps: true });

specialiteSchema.index({ nom: 1, option: 1 }, { unique: true });

module.exports = mongoose.model('Specialite', specialiteSchema);
