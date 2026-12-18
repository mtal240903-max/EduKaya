require('dotenv').config();
const app = require('./src/app');
const connectDB = require('./src/config/db');

const PORT = Number(process.env.PORT) || 5000;

if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || !process.env.JWT_REFRESH_SECRET)) {
  console.error('❌ JWT_SECRET / JWT_REFRESH_SECRET sont obligatoires en production (voir backend/.env.example). Arrêt du serveur.');
  process.exit(1);
}

// Routes
const libraryRoutes = require('./src/routes/libraryRoutes');
const authRoutes = require('./src/routes/authRoutes');
const adminRoutes = require('./src/routes/adminRoutes');
const revisionRoutes = require('./src/routes/revisionRoutes');
const subscriptionRoutes = require('./src/routes/subscriptionRoutes');
const hierarchyRoutes = require('./src/routes/hierarchyRoutes');
const paymentRoutes = require('./src/routes/paymentRoutes');
const bulletinRoutes = require('./src/routes/bulletinRoutes');

// Route de santé pour Render (ne dépend pas de MongoDB)
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use('/api/library', libraryRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/revision', revisionRoutes);
app.use('/api', subscriptionRoutes);
app.use('/api/hierarchy', hierarchyRoutes);
app.use('/api/bulletin', bulletinRoutes);
app.use('/api', paymentRoutes);

// Gestionnaire d'erreurs global
app.use((err, req, res, next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ status: 'error', message: 'Fichier trop volumineux (50 Mo maximum).' });
  }
  if (err) {
    console.error('Erreur non gérée :', err.message);
    return res.status(err.status || 400).json({ status: 'error', message: err.message || 'Une erreur est survenue.' });
  }
  next();
});

// 1) Ouvrir le port immédiatement pour passer le port scan Render
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Serveur démarré sur 0.0.0.0:${PORT}`);
  console.log(`Moteur de révision Python attendu sur : ${process.env.PYTHON_ENGINE_URL || 'http://localhost:8000'}`);
});

server.on('error', (err) => {
  console.error('❌ Erreur serveur HTTP :', err);
  process.exit(1);
});

// 2) Connecter MongoDB en arrière-plan
connectDB().catch((err) => {
  console.error('❌ Erreur de connexion à la base de données :', err);
});