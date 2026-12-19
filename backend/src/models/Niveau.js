const mongoose = require('mongoose');

const niveauSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true },
  option: { type: mongoose.Schema.Types.ObjectId, ref: 'Option', required: true },
  // Niveau de Master (ex. « Master 1 ») : jamais visible par un étudiant de Licence, même s'il est rangé sous une option de Licence.
  // Un niveau dont le nom commence par « Master » est aussi traité comme tel (anciennes données).
  master: { type: Boolean, default: false },
  actif: { type: Boolean, default: true }
}, {
  timestamps: true
});

niveauSchema.index({ nom: 1, option: 1 }, { unique: true });

module.exports = mongoose.model('Niveau', niveauSchema);
