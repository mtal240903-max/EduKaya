const mongoose = require('mongoose');

// Racine de l'arborescence académique. Gérée exclusivement par le Super Admin
// (voir requireRole('super-admin') dans hierarchyRoutes.js).
const faculteSchema = new mongoose.Schema({
  nom: { type: String, required: true, trim: true, unique: true },
  // 🟢 Logo de la faculté, téléversé par le Super Admin (Cloudinary, dossier
  // 'edukaya-logos'). Affiché sur l'écran d'entrée de la Bibliothèque.
  logoUrl: { type: String, default: null },
  // 🟢 Note à partir de laquelle une UE est validée dans cette faculté (sur 20).
  seuilValidation: { type: Number, default: 10, min: 0, max: 20 },
  actif: { type: Boolean, default: true }
}, {
  timestamps: true
});

module.exports = mongoose.model('Faculte', faculteSchema);
