import api from './api';

const unwrap = (promise) =>
  promise.then((res) => res.data).catch((error) => {
    throw error.response?.data || { message: 'Erreur réseau.' };
  });

// 'level' est l'un de : facultes | options | niveaux | semestres | matieres | chapitres
export const hierarchyService = {
<<<<<<< HEAD
=======
  // Sans connexion (écran d'inscription) : facultes | options | specialites
  getPublicLevel: (level, parentId) => unwrap(api.get(`/hierarchy/public/${level}`, { params: parentId ? { parentId } : {} })),
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
  getLevel: (level, parentId) => unwrap(api.get(`/hierarchy/${level}`, { params: parentId ? { parentId } : {} })),
  // Liste plate avec fil d'Ariane, pour les sélecteurs de formulaires (level: semestres|matieres|chapitres)
  getFlatList: (level) => unwrap(api.get(`/hierarchy/flat/${level}`)),
  // `extra` = champs numériques propres au niveau (seuilValidation, numero, credits, poidsTD, poidsDevoir)
  createLevelItem: (level, nom, parentId, extra = {}) => unwrap(api.post(`/hierarchy/${level}`, { nom, parentId, ...extra })),
  updateLevelItem: (level, id, nom, extra = {}) => unwrap(api.put(`/hierarchy/${level}/${id}`, { ...(nom !== undefined ? { nom } : {}), ...extra })),
  toggleLevelItem: (level, id) => unwrap(api.patch(`/hierarchy/${level}/${id}/toggle`)),
  deleteLevelItem: (level, id) => unwrap(api.delete(`/hierarchy/${level}/${id}`)),

  // Logo d'une faculté (Super Admin). `asset` vient d'expo-image-picker ({ uri, mimeType, fileName }).
  uploadFaculteLogo: (id, asset) => {
    const formData = new FormData();
    formData.append('file', {
      uri: asset.uri,
      name: asset.fileName || 'logo.jpg',
      type: asset.mimeType || 'image/jpeg',
    });
    return unwrap(api.put(`/hierarchy/facultes/${id}/logo`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }));
  },
  removeFaculteLogo: (id) => unwrap(api.delete(`/hierarchy/facultes/${id}/logo`)),
};

export default hierarchyService;
