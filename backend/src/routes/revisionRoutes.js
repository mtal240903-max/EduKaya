const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const { getQueue, submitAnswer, getStats, browseRevision } = require('../controllers/revisionController');

router.use(protect);

router.get('/queue', getQueue);
router.post('/answer', submitAnswer);
router.get('/stats', getStats);

// Choix de la matière : Faculté → Option → Niveau → Semestre → Matière (avec nombre de questions)
router.get('/browse', browseRevision);

module.exports = router;
