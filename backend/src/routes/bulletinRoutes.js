const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { listSemestres, getBulletin, saveNotes, getPdf } = require('../controllers/bulletinController');

// Carnet de notes PERSONNEL : tout passe par l'identifiant de la personne connectée.
router.use(protect);
router.get('/semestres', listSemestres);
router.get('/semestres/:id', getBulletin);
router.put('/semestres/:id/notes', saveNotes);
router.get('/semestres/:id/pdf', getPdf);

module.exports = router;
