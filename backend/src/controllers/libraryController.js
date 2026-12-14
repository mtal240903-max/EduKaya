const mongoose = require('mongoose');
const Document = require('../models/Document');
const Matiere = require('../models/Matiere');
const Chapitre = require('../models/Chapitre');
const Ecu = require('../models/Ecu');
const User = require('../models/User');
const { getAccessibleMatiereIds } = require('../utils/accessControl');
const { browseHierarchy, rollUpCounts } = require('../utils/browseHierarchy');
const { fromMatiere, fromChapitre } = require('../utils/breadcrumb');
const { escapeRegex } = require('../utils/escapeRegex');
const { isCloudinaryConfigured } = require('../config/cloudinary');
const { canMatiere, ZONE_FORBIDDEN_MESSAGE } = require('../utils/adminZones');
const { uploadBufferToCloudinary } = require('../utils/cloudinaryUpload');

// Peuple la chaîne complète (matiere → semestre → niveau → option → faculte) pour
// l'affichage, et attache une chaîne 'breadcrumb' lisible directement dans la réponse.
const MATIERE_CHAIN = {
  path: 'matiere',
  populate: { path: 'semestre', populate: { path: 'niveau', populate: { path: 'option', populate: { path: 'faculte' } } } }
};
// Matière (avec toute sa chaîne parente) + chapitre optionnel
const HIERARCHY_POPULATE = [MATIERE_CHAIN, { path: 'chapitre' }, { path: 'ecu' }];

function withBreadcrumb(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  obj.matiereBreadcrumb = fromMatiere(obj.matiere);
  if (obj.ecu) obj.ecuNom = obj.ecu.nom;
  if (obj.chapitre) obj.chapitreBreadcrumb = fromChapitre({ ...obj.chapitre, matiere: obj.matiere });
  return obj;
}

// Récupérer les documents accessibles, avec filtres optionnels.
// 🟢 Contrôle d'accès serveur : un étudiant ne voit QUE les documents dont la
// matière appartient à un semestre où il a un abonnement actif. Ce n'est jamais
// juste un filtre d'affichage côté app — voir §8/§20 de la spec validée.
// Générateur pseudo-aléatoire à graine (mulberry32) : même seed → même séquence.
const seededRandom = (seed) => {
  let a = 0;
  for (const ch of String(seed)) a = (Math.imul(31, a) + ch.charCodeAt(0)) | 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// Fisher-Yates : mélange uniforme sur place.
const shuffleInPlace = (arr, seed) => {
  const rand = seed ? seededRandom(seed) : Math.random;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

exports.getDocuments = async (req, res) => {
  try {
    const { matiere, chapitre, ecu, categorie, search } = req.query;
    let filter = { statut: 'actif' };

    if (matiere) filter.matiere = matiere;
    if (chapitre) filter.chapitre = chapitre;
    if (ecu) filter.ecu = ecu;
    if (categorie) filter.categorie = categorie;

    if (search) {
      filter.$or = [
        { titre: { $regex: escapeRegex(search), $options: 'i' } },
        { description: { $regex: escapeRegex(search), $options: 'i' } },
        { auteur: { $regex: escapeRegex(search), $options: 'i' } }
      ];
    }

    // Les admins/super-admin voient tout ce qui est actif ; un étudiant est
    // restreint aux matières couvertes par un abonnement en cours.
    if (req.user.role === 'student') {
      const accessibleMatiereIds = await getAccessibleMatiereIds(req.user.id);
      if (accessibleMatiereIds.length === 0) {
        return res.status(200).json({ status: 'success', count: 0, documents: [], aucunAbonnementActif: true });
      }
      filter.matiere = filter.matiere
        ? (accessibleMatiereIds.includes(filter.matiere) ? filter.matiere : null) // matière demandée hors accès
        : { $in: accessibleMatiereIds };
      if (filter.matiere === null) {
        return res.status(200).json({ status: 'success', count: 0, documents: [] });
      }
    }

    // 🟢 Ordre ALÉATOIRE (et non plus par date d'ajout) : tous les documents
    // ont ainsi une chance d'être vus, pas seulement les plus récents. Le client
    // envoie une `seed` : même graine = même ordre (stable pendant la recherche et
    // le défilement), nouvelle graine (pull-to-refresh) = nouveau mélange.
    // Sans seed, le mélange est totalement aléatoire à chaque appel.
    const documents = await Document.find(filter).populate(HIERARCHY_POPULATE);
    shuffleInPlace(documents, req.query.seed);
    res.status(200).json({ status: 'success', count: documents.length, documents: documents.map(withBreadcrumb) });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

exports.getDocumentById = async (req, res) => {
  try {
    const document = await Document.findById(req.params.id).populate(HIERARCHY_POPULATE);
    if (!document || document.statut !== 'actif') {
      return res.status(404).json({ status: 'error', message: 'Document introuvable.' });
    }

    if (req.user.role === 'student') {
      const accessibleMatiereIds = await getAccessibleMatiereIds(req.user.id);
      if (!document.matiere || !accessibleMatiereIds.includes(document.matiere._id.toString())) {
        return res.status(403).json({ status: 'error', message: "Vous n'avez pas d'abonnement actif pour ce semestre." });
      }
    }

    res.status(200).json({ status: 'success', document: withBreadcrumb(document) });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

exports.toggleFavorite = async (req, res) => {
  try {
    const documentId = req.params.id;
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ status: 'error', message: 'Utilisateur introuvable.' });

    const index = user.favoris.indexOf(documentId);
    let isFavorite = false;

    if (index > -1) {
      user.favoris.splice(index, 1);
    } else {
      user.favoris.push(documentId);
      isFavorite = true;
    }

    await user.save();

    res.status(200).json({
      status: 'success',
      message: isFavorite ? 'Document ajouté aux favoris' : 'Document retiré des favoris',
      isFavorite,
      favoris: user.favoris
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

exports.getFavoriteDocuments = async (req, res) => {
  try {
    const user = await User.findById(req.user.id).populate({ path: 'favoris', populate: HIERARCHY_POPULATE });
    if (!user) return res.status(404).json({ status: 'error', message: 'Utilisateur introuvable.' });

    // Un document favori dont l'abonnement a expiré depuis ne doit plus remonter ici.
    let documents = user.favoris;
    if (req.user.role === 'student') {
      const accessibleMatiereIds = await getAccessibleMatiereIds(req.user.id);
      documents = documents.filter((d) => d.matiere && accessibleMatiereIds.includes(d.matiere._id.toString()));
    }

    res.status(200).json({ status: 'success', count: documents.length, documents: documents.map(withBreadcrumb) });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
};

async function validateHierarchyRefs({ matiere, chapitre, ecu }) {
  const matiereDoc = await Matiere.findById(matiere);
  if (!matiereDoc) throw new Error('UE introuvable — sélectionne-la depuis la liste.');
  if (chapitre) {
    const chapitreDoc = await Chapitre.findById(chapitre);
    if (!chapitreDoc) throw new Error('Chapitre introuvable.');
    if (chapitreDoc.matiere.toString() !== matiere) {
      throw new Error("Ce chapitre n'appartient pas à l'UE sélectionnée.");
    }
  }
  if (ecu) {
    const ecuDoc = await Ecu.findById(ecu);
    if (!ecuDoc) throw new Error('ECU introuvable.');
    if (ecuDoc.matiere.toString() !== String(matiere)) {
      throw new Error("Cet ECU n'appartient pas à l'UE sélectionnée.");
    }
  }
}

// Un champ facultatif vide (formulaire / multipart) devient "pas de valeur".
const emptyToUndefined = (v) => (v === '' || v === 'null' || v === null ? undefined : v);

// (Admin, scope bibliotheque) Ajouter un nouveau document
exports.createDocument = async (req, res) => {
  try {
    const { titre, description, auteur, matiere, categorie, annee, taille, url, miniature, droitsAcces } = req.body;
    const chapitre = emptyToUndefined(req.body.chapitre);
    const ecu = emptyToUndefined(req.body.ecu);

    if (!matiere) {
      return res.status(400).json({ status: 'error', message: 'La matière est requise (sélectionne-la dans la liste).' });
    }
    await validateHierarchyRefs({ matiere, chapitre, ecu });
    if (!(await canMatiere(req, matiere))) return res.status(403).json({ status: 'error', message: ZONE_FORBIDDEN_MESSAGE });

    const newDocument = await Document.create({
      titre, description, auteur, matiere, chapitre, ecu, categorie,
      annee, taille, url, miniature, droitsAcces,
      publiePar: req.user.id
    });

    res.status(201).json({ status: 'success', message: 'Document ajouté avec succès', document: newDocument });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// (Admin, scope bibliotheque) Upload + création en une seule étape, exécutés
// entièrement côté serveur.
//
// 🔒 Remplace l'ancien flux où l'app mobile uploadait directement sur
// Cloudinary avec un "unsigned preset" embarqué dans le bundle — n'importe qui
// pouvait alors extraire ce preset de l'APK et uploader des fichiers sur le
// compte Cloudinary sans jamais passer par un compte admin EduKaya. Ici,
// l'upload est signé avec la clé secrète Cloudinary (jamais envoyée au
// client) et la route elle-même exige un JWT admin + le scope 'bibliotheque'
// (voir libraryRoutes.js) — donc protégée à deux niveaux.
exports.uploadDocument = async (req, res) => {
  try {
    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        status: 'error',
        message: "Upload indisponible : Cloudinary n'est pas configuré côté serveur (voir backend/.env.example)."
      });
    }
    if (!req.file) {
      return res.status(400).json({ status: 'error', message: 'Aucun fichier reçu.' });
    }

    const { titre, description, auteur, matiere, categorie, annee, miniature, droitsAcces } = req.body;
    const chapitre = emptyToUndefined(req.body.chapitre);
    const ecu = emptyToUndefined(req.body.ecu);

    if (!titre || !matiere || !categorie) {
      return res.status(400).json({ status: 'error', message: 'Titre, matière et catégorie sont requis.' });
    }
    await validateHierarchyRefs({ matiere, chapitre, ecu });
    if (!(await canMatiere(req, matiere))) return res.status(403).json({ status: 'error', message: ZONE_FORBIDDEN_MESSAGE });

    const uploaded = await uploadBufferToCloudinary(req.file.buffer);

    const newDocument = await Document.create({
      titre, description, auteur, matiere, chapitre, ecu, categorie,
      annee: annee ? Number(annee) : undefined,
      taille: uploaded.bytes,
      url: uploaded.secure_url,
      miniature, droitsAcces,
      publiePar: req.user.id
    });

    res.status(201).json({ status: 'success', message: 'Document ajouté avec succès', document: newDocument });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// (Admin, scope bibliotheque) Modifier un document existant, À TOUT MOMENT.
// Accepte du JSON (champs texte) OU du multipart (mêmes champs + un nouveau
// fichier optionnel dans le champ 'file' pour REMPLACER le fichier de l'épreuve).
exports.updateDocument = async (req, res) => {
  try {
    const existing = await Document.findById(req.params.id);
    if (!existing) return res.status(404).json({ status: 'error', message: 'Document introuvable.' });
    // Il faut avoir la main sur la matière actuelle ET sur la nouvelle si elle change.
    if (!(await canMatiere(req, existing.matiere))) return res.status(403).json({ status: 'error', message: ZONE_FORBIDDEN_MESSAGE });
    if (req.body.matiere && !(await canMatiere(req, req.body.matiere))) return res.status(403).json({ status: 'error', message: ZONE_FORBIDDEN_MESSAGE });

    const allowedFields = ['titre', 'description', 'auteur', 'matiere', 'chapitre', 'ecu', 'categorie', 'annee', 'taille', 'url', 'miniature', 'droitsAcces', 'statut'];
    const updates = {};
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    });

    // En multipart tout arrive en texte : on normalise les valeurs "vides".
    if ('chapitre' in updates && (updates.chapitre === '' || updates.chapitre === 'null')) updates.chapitre = null;
    if ('ecu' in updates && (updates.ecu === '' || updates.ecu === 'null')) updates.ecu = null;
    if ('annee' in updates) {
      if (updates.annee === '' || updates.annee === null || updates.annee === 'null') updates.annee = null;
      else if (Number.isNaN(Number(updates.annee))) {
        return res.status(400).json({ status: 'error', message: "L'année doit être un nombre." });
      } else updates.annee = Number(updates.annee);
    }
    ['titre', 'categorie'].forEach((f) => {
      if (f in updates && !String(updates[f]).trim()) {
        throw new Error(`Le champ "${f}" ne peut pas être vide.`);
      }
      if (f in updates) updates[f] = String(updates[f]).trim();
    });

    // Rattachement : si la matière change sans nouveau chapitre, l'ancien chapitre
    // (qui appartenait à l'ancienne matière) est retiré au lieu de bloquer la modification.
    const oldMatiere = existing.matiere.toString();
    if (updates.matiere && updates.matiere !== oldMatiere && !('chapitre' in updates)) {
      updates.chapitre = null;
    }
    // Idem pour l'ECU : celui de l'ancienne UE ne peut pas rester.
    if (updates.matiere && updates.matiere !== oldMatiere && !('ecu' in updates)) {
      updates.ecu = null;
    }
    if (updates.matiere || 'chapitre' in updates || 'ecu' in updates) {
      await validateHierarchyRefs({
        matiere: updates.matiere || oldMatiere,
        chapitre: 'chapitre' in updates ? updates.chapitre : existing.chapitre?.toString(),
        ecu: 'ecu' in updates ? updates.ecu : existing.ecu?.toString()
      });
    }

    // Remplacement du fichier (optionnel) : même chemin sécurisé que l'upload initial.
    if (req.file) {
      if (!isCloudinaryConfigured()) {
        return res.status(503).json({ status: 'error', message: "Upload indisponible : Cloudinary n'est pas configuré côté serveur." });
      }
      const uploaded = await uploadBufferToCloudinary(req.file.buffer);
      updates.url = uploaded.secure_url;
      updates.taille = uploaded.bytes;
    }

    const document = await Document.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
      .populate(HIERARCHY_POPULATE);

    res.status(200).json({ status: 'success', message: 'Document mis à jour.', document: withBreadcrumb(document) });
  } catch (error) {
    res.status(400).json({ status: 'error', message: error.message });
  }
};

// GET /api/library/browse?level=facultes|options|niveaux|semestres|matieres&parentId=...
// Compte les épreuves (documents actifs) accessibles — voir utils/browseHierarchy.js
exports.browseLibrary = (req, res) =>
  browseHierarchy(req, res, { model: Document, match: { statut: 'actif' }, countField: 'documentCount' });
exports._rollUpCounts = rollUpCounts; // exposé pour les tests
