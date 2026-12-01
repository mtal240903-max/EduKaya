import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';

// 🟢 Les téléchargements doivent être individuels et confidentiels : si deux
// comptes se connectent sur le même téléphone, l'un ne doit jamais voir ni
// pouvoir ouvrir les documents téléchargés par l'autre. On isole donc à la
// fois le registre (AsyncStorage) ET le dossier de fichiers par utilisateur
// connecté, au lieu d'une clé/chemin uniques partagés par tout le monde.
const REGISTRY_KEY_PREFIX = 'downloadedDocuments_';
const DOWNLOAD_DIR_ROOT = FileSystem.documentDirectory + 'edukaya-downloads/';

const getCurrentUserId = async () => {
  const raw = await AsyncStorage.getItem('user');
  const user = raw ? JSON.parse(raw) : null;
  // 🟢 Le backend expose l'utilisateur via publicUser() (voir authController.js),
  // qui renvoie désormais `_id` directement (même convention que partout ailleurs
  // dans l'app) — on ne doit donc JAMAIS lire `.id` ici, seulement `._id`.
  if (!user?._id) {
    throw new Error("Utilisateur non connecté : impossible d'accéder aux téléchargements.");
  }
  return user._id;
};

const getDownloadDir = async () => {
  const userId = await getCurrentUserId();
  return `${DOWNLOAD_DIR_ROOT}${userId}/`;
};

const ensureDirExists = async () => {
  const dir = await getDownloadDir();
  const dirInfo = await FileSystem.getInfoAsync(dir);
  if (!dirInfo.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
};

const getRegistry = async () => {
  const userId = await getCurrentUserId();
  const raw = await AsyncStorage.getItem(REGISTRY_KEY_PREFIX + userId);
  return raw ? JSON.parse(raw) : {};
};

const saveRegistry = async (registry) => {
  const userId = await getCurrentUserId();
  await AsyncStorage.setItem(REGISTRY_KEY_PREFIX + userId, JSON.stringify(registry));
};

const guessExtension = (url, fallback = 'pdf') => {
  const match = (url || '').match(/\.([a-zA-Z0-9]{2,4})(\?|$)/);
  return match ? match[1] : fallback;
};

export const downloadService = {
  // Liste tous les documents actuellement disponibles hors-ligne
  async getDownloaded() {
    const registry = await getRegistry();
    return Object.values(registry).sort((a, b) => new Date(b.downloadedAt) - new Date(a.downloadedAt));
  },

  async isDownloaded(documentId) {
    const registry = await getRegistry();
    return !!registry[documentId];
  },

  // Télécharge réellement le fichier du document et l'enregistre localement.
  // onProgress(ratio 0..1) est optionnel, pour une barre de progression.
  async download(document, onProgress) {
    const dir = await ensureDirExists();

    if (!document.url) {
      throw new Error("Ce document n'a pas de fichier associé.");
    }

    const ext = guessExtension(document.url);
    const localUri = `${dir}${document._id}.${ext}`;

    const downloadResumable = FileSystem.createDownloadResumable(
      document.url,
      localUri,
      {},
      (progressEvent) => {
        if (onProgress) {
          const ratio = progressEvent.totalBytesExpectedToWrite
            ? progressEvent.totalBytesWritten / progressEvent.totalBytesExpectedToWrite
            : 0;
          onProgress(ratio);
        }
      }
    );

    const result = await downloadResumable.downloadAsync();
    if (!result || !result.uri) {
      throw new Error('Le téléchargement a échoué.');
    }

    const fileInfo = await FileSystem.getInfoAsync(result.uri);

    const registry = await getRegistry();
    registry[document._id] = {
      id: document._id,
      titre: document.titre,
      auteur: document.auteur,
      // Gardé pour pouvoir rouvrir le document dans la visionneuse en ligne (DocumentViewer)
      // même après téléchargement — le fichier local sert de repli hors connexion.
      url: document.url,
      // Le document arrive avec sa matière peuplée (objet) : on stocke des chaînes lisibles
      // dans le registre local, pour que l'écran Téléchargements fonctionne hors connexion.
      matiere: document.matiere?.nom || document.matiere,
      niveau: document.matiere?.semestre?.niveau?.nom || document.niveau,
      semestre: document.matiere?.semestre?.nom || document.semestre,
      categorie: document.categorie,
      taille: fileInfo.size || document.taille || 0,
      localUri: result.uri,
      downloadedAt: new Date().toISOString(),
    };
    await saveRegistry(registry);

    return registry[document._id];
  },

  async remove(documentId) {
    const registry = await getRegistry();
    const entry = registry[documentId];
    if (entry?.localUri) {
      try {
        await FileSystem.deleteAsync(entry.localUri, { idempotent: true });
      } catch (e) {
        // Le fichier a peut-être déjà été supprimé du disque ; on nettoie quand même le registre.
      }
    }
    delete registry[documentId];
    await saveRegistry(registry);
  },

  async getTotalSize() {
    const registry = await getRegistry();
    return Object.values(registry).reduce((sum, d) => sum + (d.taille || 0), 0);
  },

  // 🟢 À appeler à la déconnexion : supprime du disque tous les fichiers
  // téléchargés par l'utilisateur actuellement connecté, ainsi que son
  // registre. Sur un appareil partagé entre plusieurs comptes, ça garantit
  // qu'aucun document téléchargé ne survit après la déconnexion — pas même
  // invisible sur le disque. Doit être appelé AVANT que 'user' soit retiré
  // d'AsyncStorage (sinon on ne sait plus de quel utilisateur nettoyer).
  async clearForCurrentUser() {
    try {
      const dir = await getDownloadDir();
      const dirInfo = await FileSystem.getInfoAsync(dir);
      if (dirInfo.exists) {
        await FileSystem.deleteAsync(dir, { idempotent: true });
      }
      const userId = await getCurrentUserId();
      await AsyncStorage.removeItem(REGISTRY_KEY_PREFIX + userId);
    } catch (e) {
      // Pas d'utilisateur connecté ou rien à nettoyer : on laisse la déconnexion continuer.
    }
  },
};

export default downloadService;
