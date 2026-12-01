const multer = require('multer');

// Fichier reçu en mémoire (Buffer) puis streamé directement vers Cloudinary —
// jamais écrit sur le disque du serveur, donc rien à nettoyer et aucun chemin
// de fichier à faire confiance.
const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 Mo — cohérent avec un cours/poly scanné

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(new Error('Type de fichier non autorisé. Formats acceptés : PDF, Word, PowerPoint, Excel, images.'));
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter,
});

// 🟢 Variante réservée aux images (logos de faculté) : 5 Mo max, images seulement.
const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const uploadImage = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Logo non valide. Formats acceptés : PNG, JPEG, WEBP.'));
    }
    cb(null, true);
  },
});

// Le Content-Type est déclaré par le client : on vérifie aussi les premiers
// octets du fichier (signature PNG / JPEG / WEBP) avant de l'envoyer à Cloudinary.
const looksLikeImage = (buf) => {
  if (!buf || buf.length < 12) return false;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const webp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return png || jpeg || webp;
};

module.exports = upload;
module.exports.uploadImage = uploadImage;
module.exports.looksLikeImage = looksLikeImage;
