import React, { useState } from 'react';
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { uploadDocumentToCloudinary } from '../../../services/cloudinaryService';
import libraryService from '../../../services/libraryService';
import HierarchyPicker from '../../../components/HierarchyPicker';
import styles from './styles';

// `onSubmit` ici n'est plus responsable de créer le document (c'est fait côté
// serveur, dans la même requête que l'upload) : c'est juste un callback de
// succès (fermer le formulaire, rafraîchir la liste). Voir cloudinaryService.js
// pour le détail du changement de flux (sécurité : upload déplacé côté serveur).
//
// 🟢 Deux modes : création (sans `document`) ou MODIFICATION d'une épreuve déjà
// publiée (`document` fourni) — possible à tout moment : titre, description,
// auteur, UE/ECU/chapitre, catégorie, année, et même le fichier lui-même
// (optionnel : sans nouveau fichier, l'ancien est conservé).
export default function DocumentForm({ onSubmit, document: editing = null, onCancel }) {
  const isEdit = !!editing;
  const [titre, setTitre] = useState(editing?.titre || '');
  const [description, setDescription] = useState(editing?.description || '');
  const [auteur, setAuteur] = useState(editing?.auteur || '');
  const [matiereId, setMatiereId] = useState(editing?.matiere?._id || null);
  const [chapitreId, setChapitreId] = useState(editing?.chapitre?._id || null);
  const [ecuId, setEcuId] = useState(editing?.ecu?._id || null);
  const [categorie, setCategorie] = useState(editing?.categorie || '');
  const [annee, setAnnee] = useState(isEdit ? (editing?.annee ? String(editing.annee) : '') : String(new Date().getFullYear()));
  const [file, setFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  const handlePickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      setFile(result.assets[0]);
    } catch (error) {
      Alert.alert('Erreur', "Impossible d'ouvrir le sélecteur de fichiers.");
    }
  };

  const handleSubmit = async () => {
    if (!titre.trim() || !matiereId || !categorie.trim()) {
      Alert.alert('Formulaire incomplet', 'Titre, UE et catégorie sont requis.');
      return;
    }
    if (!file && !isEdit) {
      Alert.alert('Fichier manquant', 'Choisis le fichier du document à uploader.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    try {
      if (isEdit) {
        const fields = {
          titre: titre.trim(),
          description: description.trim(),
          auteur: auteur.trim(),
          matiere: matiereId,
          chapitre: chapitreId || '',   // '' = aucun chapitre
          ecu: ecuId || '',             // '' = aucun ECU
          categorie: categorie.trim(),
          annee: annee ? parseInt(annee, 10) : '',
        };
        let result;
        if (file) {
          // Nouveau fichier : multipart, le serveur remplace le fichier de l'épreuve.
          const formData = new FormData();
          formData.append('file', { uri: file.uri, name: file.name || 'document', type: file.mimeType || 'application/octet-stream' });
          Object.entries(fields).forEach(([k, v]) => formData.append(k, String(v)));
          result = await libraryService.updateDocumentWithFile(editing._id, formData, setUploadProgress);
        } else {
          result = await libraryService.updateDocument(editing._id, { ...fields, chapitre: chapitreId || null, ecu: ecuId || null, annee: annee ? parseInt(annee, 10) : null });
        }
        await onSubmit(result.document);
        return;
      }

      // Upload du fichier ET création du document en une seule requête, gérées
      // entièrement par notre backend (plus d'appel direct à Cloudinary depuis l'app).
      const result = await uploadDocumentToCloudinary(
        file,
        {
          titre: titre.trim(),
          description: description.trim() || undefined,
          auteur: auteur.trim() || undefined,
          matiere: matiereId,
          chapitre: chapitreId || undefined,
          ecu: ecuId || undefined,
          categorie: categorie.trim(),
          annee: annee ? parseInt(annee, 10) : undefined,
        },
        setUploadProgress
      );
      await onSubmit(result.document);
    } catch (error) {
      Alert.alert('Échec', error.message || "L'upload ou la création a échoué.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={styles.formCard}>
      <Text style={styles.formLabel}>{isEdit ? "Fichier (laisse vide pour garder l'actuel)" : 'Fichier *'}</Text>
      <TouchableOpacity style={styles.filePickerBtn} onPress={handlePickFile} disabled={uploading}>
        <Ionicons name="document-attach-outline" size={16} color="#00f2fe" />
        <Text style={styles.filePickerBtnText} numberOfLines={1}>
          {file ? file.name : (isEdit ? 'Remplacer le fichier (optionnel)' : 'Choisir un fichier (PDF, Word, image...)')}
        </Text>
      </TouchableOpacity>

      <Text style={styles.formLabel}>Titre *</Text>
      <TextInput style={styles.formInput} value={titre} onChangeText={setTitre} placeholder="Ex: Cours de Nutrition - Chapitre 2" placeholderTextColor="#64748b" />

      <Text style={styles.formLabel}>Description</Text>
      <TextInput style={[styles.formInput, styles.formTextarea]} value={description} onChangeText={setDescription} placeholder="Résumé du contenu" placeholderTextColor="#64748b" multiline />

      <Text style={styles.formLabel}>Auteur</Text>
      <TextInput style={styles.formInput} value={auteur} onChangeText={setAuteur} placeholder="Ex: Pr. Dupont" placeholderTextColor="#64748b" />

      <HierarchyPicker
        level="matieres"
        label="UE *"
        placeholder="Sélectionner l'UE..."
        value={matiereId}
        initialLabel={editing?.matiereBreadcrumb}
        onChange={(id) => { setMatiereId(id); setChapitreId(null); setEcuId(null); }}
      />
      <HierarchyPicker
        level="ecus"
        label="ECU (optionnel)"
        placeholder="Sélectionner un ECU..."
        value={ecuId}
        initialLabel={editing?.ecu?.nom}
        onChange={setEcuId}
        filterParentId={matiereId}
      />
      <HierarchyPicker
        level="chapitres"
        label="Chapitre (optionnel)"
        placeholder="Sélectionner un chapitre..."
        value={chapitreId}
        initialLabel={editing?.chapitreBreadcrumb}
        onChange={setChapitreId}
        filterParentId={matiereId}
      />

      <Text style={styles.formLabel}>Catégorie * (Cours, TD, Exercice, Examen...)</Text>
      <TextInput style={styles.formInput} value={categorie} onChangeText={setCategorie} placeholder="Ex: Cours" placeholderTextColor="#64748b" />
      <TextInput style={styles.formInput} value={annee} onChangeText={setAnnee} placeholder="Année" placeholderTextColor="#64748b" keyboardType="numeric" />

      {uploading && (
        <View style={styles.uploadProgressBarBg}>
          <View style={[styles.uploadProgressBarFill, { width: `${Math.round(uploadProgress * 100)}%` }]} />
        </View>
      )}

      <TouchableOpacity style={styles.submitFormBtn} onPress={handleSubmit} disabled={uploading}>
        {uploading ? (
          <Text style={styles.submitFormBtnText}>Envoi en cours… {Math.round(uploadProgress * 100)}%</Text>
        ) : (
          <Text style={styles.submitFormBtnText}>{isEdit ? 'Enregistrer les modifications' : 'Uploader et publier'}</Text>
        )}
      </TouchableOpacity>
      {isEdit && onCancel ? (
        <TouchableOpacity style={styles.filePickerBtn} onPress={onCancel} disabled={uploading}>
          <Text style={styles.filePickerBtnText}>Annuler</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
