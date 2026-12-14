import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import api, { API_URL } from './api';
import tokenStorage from './tokenStorage';

const unwrap = (p) => p.then((r) => r.data).catch((e) => { throw new Error(e.response?.data?.message || e.message); });

// Carnet de notes PERSONNEL : le serveur ne renvoie que ceux de la personne connectée.
const bulletinService = {
  listSemestres: () => unwrap(api.get('/bulletin/semestres')),
  get: (semestreId) => unwrap(api.get(`/bulletin/semestres/${semestreId}`)),
  // notes = [{ cle, td, devoir, poidsTD?, poidsDevoir? }] — remplace toutes les notes du semestre
  save: (semestreId, notes) => unwrap(api.put(`/bulletin/semestres/${semestreId}/notes`, { notes })),

  // Télécharge le PDF puis ouvre le menu de partage (enregistrer, WhatsApp, imprimer...).
  async downloadPdf(semestreId, label = 'bulletin') {
    // Un appel normal d'abord : il rafraîchit le jeton s'il a expiré (intercepteur de api.js).
    await api.get(`/bulletin/semestres/${semestreId}`);
    const token = await tokenStorage.getAccessToken();
    const safe = String(label).replace(/[^a-zA-Z0-9_-]/g, '_');
    const uri = `${FileSystem.cacheDirectory}${safe}.pdf`;
    const res = await FileSystem.downloadAsync(`${API_URL}/bulletin/semestres/${semestreId}/pdf`, uri, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status !== 200) throw new Error('Impossible de générer le PDF pour le moment.');
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(res.uri, { mimeType: 'application/pdf', dialogTitle: 'Mon bulletin', UTI: 'com.adobe.pdf' });
    }
    return res.uri;
  },
};

export default bulletinService;
