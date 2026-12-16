import React, { useState, useCallback } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, SafeAreaView, Alert, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Download,
  FileText,
  HardDrive,
  ChevronDown,
  CheckCircle2,
  MoreVertical,
  Info,
  Settings,
  Layers,
  Eye,
} from 'lucide-react-native';
import downloadService from '../services/downloadService';
import { useTheme } from '../context/ThemeContext';
import AppHeader from '../components/AppHeader';

const MAX_DOWNLOADS = 20;
const MAX_STORAGE_BYTES = 5 * 1024 * 1024 * 1024; // 5 Go, cohérent avec l'ancien design

const formatSize = (bytes) => {
  if (!bytes) return '0 Mo';
  const mo = bytes / (1024 * 1024);
  if (mo >= 1024) return `${(mo / 1024).toFixed(2)} Go`;
  return `${mo.toFixed(1)} Mo`;
};

const formatDate = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR');
};

export default function DownloadsScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const [selectedFilter, setSelectedFilter] = useState('Tous');
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadFiles = useCallback(async () => {
    try {
      const downloaded = await downloadService.getDownloaded();
      setFiles(downloaded);
    } catch (error) {
      Alert.alert('Erreur', "Impossible de charger les téléchargements.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Recharge à chaque fois que l'écran redevient actif (après un téléchargement depuis la Bibliothèque)
  useFocusEffect(useCallback(() => { loadFiles(); }, [loadFiles]));

  const handleOpen = (item) => {
    // On privilégie la visionneuse en ligne (url Cloudinary d'origine) ; si elle échoue
    // (hors connexion), l'écran propose automatiquement d'ouvrir la copie locale.
    navigation && navigation.navigate('DocumentViewer', {
      url: item.url,
      titre: item.titre,
      localUri: item.localUri,
    });
  };

  const handleRemove = (item) => {
    Alert.alert('Supprimer ce fichier ?', item.titre, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          await downloadService.remove(item.id);
          loadFiles();
        },
      },
    ]);
  };

  const totalSize = files.reduce((sum, f) => sum + (f.taille || 0), 0);
  const storageRatio = Math.min(totalSize / MAX_STORAGE_BYTES, 1);
  const limitReached = files.length >= MAX_DOWNLOADS;

  const filteredFiles = files.filter((item) => {
    if (selectedFilter === 'Tous') return true;
    if (selectedFilter === 'Cours') return (item.categorie || '').toLowerCase().includes('cours');
    if (selectedFilter === 'Exercices') return (item.categorie || '').toLowerCase().includes('exercice');
    return true;
  });

  return (
    <LinearGradient colors={theme.gradient} style={styles.container}>
      <SafeAreaView style={styles.safeArea}>

        <AppHeader
          variant="root"
          rightActions={[
            { key: 'search', icon: 'search-outline', onPress: () => navigation && navigation.navigate('Library') },
            { key: 'profile', icon: 'person', onPress: () => navigation && navigation.navigate('Profile') },
          ]}
        />

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

          {/* Titre de la section */}
          <View style={styles.titleSection}>
            <View style={styles.mainTitleRow}>
              <Download color={theme.accentAlt} size={28} />
              <Text style={styles.title}>Téléchargements</Text>
            </View>
            <Text style={styles.subtitle}>
              Accédez à vos documents hors connexion, même sans Internet.
            </Text>
          </View>

          {/* Cartes de statistiques / stock */}
          <View style={styles.statsContainer}>
            <View style={styles.statCard}>
              <View style={styles.statLeft}>
                <View style={styles.circularProgressContainer}>
                  <View style={styles.progressRing}>
                    <Text style={styles.progressText}>{files.length}/{MAX_DOWNLOADS}</Text>
                  </View>
                </View>
                <View>
                  <Text style={styles.statCardTitle}>Documents téléchargés</Text>
                  <Text style={styles.statCardSubtitle}>
                    {limitReached
                      ? 'Limite atteinte — supprime un document pour en ajouter un nouveau.'
                      : `Vous pouvez encore télécharger ${MAX_DOWNLOADS - files.length} documents.`}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.storageCard}>
              <View style={styles.storageHeader}>
                <HardDrive color={theme.accentAlt} size={16} style={{ marginRight: 6 }} />
                <Text style={styles.storageLabel}>Espace utilisé</Text>
                <Text style={styles.storageValue}>{formatSize(totalSize)} / 5 Go</Text>
              </View>
              <View style={styles.progressBarBackground}>
                <View style={[styles.progressBarFill, { width: `${storageRatio * 100}%` }]} />
              </View>
            </View>
          </View>

          {/* Filtres */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersContainer}>
            {['Tous', 'Cours', 'Exercices'].map((filter) => {
              const isActive = selectedFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  style={[styles.filterChip, isActive && styles.filterChipActive]}
                  onPress={() => setSelectedFilter(filter)}
                >
                  <Layers color={isActive ? '#FFFFFF' : theme.textSecondary} size={14} style={{ marginRight: 6 }} />
                  <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>{filter}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.listHeaderRow}>
            <Text style={styles.sectionHeading}>Mes téléchargements</Text>
            <TouchableOpacity style={styles.sortButton}>
              <Text style={styles.sortButtonText}>Plus récents</Text>
              <ChevronDown color={theme.textSecondary} size={14} style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          </View>

          {loading ? (
            <ActivityIndicator color={theme.accentAlt} style={{ marginTop: 30 }} />
          ) : filteredFiles.length === 0 ? (
            <View style={styles.emptyState}>
              <Download color={theme.borderStrong} size={40} />
              <Text style={styles.emptyText}>Aucun document téléchargé pour l'instant.</Text>
              <Text style={styles.emptySubtext}>
                Va dans la Bibliothèque et appuie sur l'icône de téléchargement d'un document.
              </Text>
            </View>
          ) : (
            filteredFiles.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={styles.documentCard}
                activeOpacity={0.85}
                onPress={() => handleOpen(item)}
              >
                <View style={styles.docCardLeft}>
                  <View style={[styles.docIconBox, { backgroundColor: theme.mode === 'dark' ? '#38BDF820' : 'rgba(8, 145, 178, 0.12)', borderColor: theme.mode === 'dark' ? '#38BDF850' : 'rgba(8, 145, 178, 0.3)' }]}>
<<<<<<< HEAD
                    <FileText color={theme.accentAlt} size={18} />
                  </View>
                  <View style={styles.docInfos}>
                    <Text style={styles.docTitle} numberOfLines={1}>{item.titre}</Text>
                    <Text style={styles.docMeta} numberOfLines={1}>
=======
                    <FileText color={theme.accentAlt} size={22} />
                  </View>
                  <View style={styles.docInfos}>
                    <Text style={styles.docTitle} numberOfLines={1}>{item.titre}</Text>
                    <Text style={styles.docMeta}>
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
                      {item.matiere}  •  {item.niveau}  •  {item.semestre}
                    </Text>
                    <View style={styles.docSubMetaRow}>
                      <View style={styles.fileTypeBadge}>
                        <Text style={styles.fileTypeText}>{item.categorie || 'Document'}</Text>
                      </View>
                      <Text style={styles.docDetailsText}>{formatSize(item.taille)}</Text>
                      <Text style={styles.docDetailsText}>📅 {formatDate(item.downloadedAt)}</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.docCardRight}>
<<<<<<< HEAD
                  <View style={styles.topRightActions}>
                    <TouchableOpacity style={styles.openIconButton} onPress={() => handleOpen(item)}>
                      <Eye color={theme.accentAlt} size={14} />
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.moreButton} onPress={() => handleRemove(item)}>
                      <MoreVertical color={theme.textMuted} size={16} />
                    </TouchableOpacity>
                  </View>
                  <View style={styles.statusRow}>
                    <CheckCircle2 color={theme.success} size={11} style={{ marginRight: 3 }} />
                    <Text style={styles.statusText}>Hors ligne</Text>
                  </View>
=======
                  <TouchableOpacity style={styles.openIconButton} onPress={() => handleOpen(item)}>
                    <Eye color={theme.accentAlt} size={16} />
                  </TouchableOpacity>
                  <View style={styles.statusRow}>
                    <CheckCircle2 color={theme.success} size={12} style={{ marginRight: 4 }} />
                    <Text style={styles.statusText}>Disponible hors ligne</Text>
                  </View>
                  <TouchableOpacity style={styles.moreButton} onPress={() => handleRemove(item)}>
                    <MoreVertical color={theme.textMuted} size={18} />
                  </TouchableOpacity>
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
                </View>
              </TouchableOpacity>
            ))
          )}

          {limitReached && (
            <View style={styles.alertCard}>
              <View style={styles.alertLeft}>
                <View style={styles.alertIconBox}>
                  <Info color={theme.accentAlt} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.alertTitle}>Limite atteinte</Text>
                  <Text style={styles.alertSubtitle}>
                    Vous avez atteint la limite de {MAX_DOWNLOADS} documents téléchargés. Supprimez un document pour en télécharger un nouveau.
                  </Text>
                </View>
              </View>
              <TouchableOpacity style={styles.manageButton} onPress={loadFiles}>
                <Settings color="#FFFFFF" size={14} style={{ marginRight: 6 }} />
                <Text style={styles.manageButtonText}>Actualiser</Text>
              </TouchableOpacity>
            </View>
          )}

        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const getStyles = (theme) => StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 120 },
  titleSection: { marginBottom: 20, marginTop: 5 },
  mainTitleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  title: { fontSize: 26, fontWeight: '800', color: theme.textPrimary, marginLeft: 10 },
  subtitle: { fontSize: 13, color: theme.textSecondary, lineHeight: 18 },

  statsContainer: {
    backgroundColor: theme.surface, borderRadius: 20, padding: 16,
    borderWidth: 1, borderColor: theme.borderStrong, marginBottom: 20,
  },
  statCard: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  statLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  circularProgressContainer: { marginRight: 14 },
  progressRing: {
    width: 54, height: 54, borderRadius: 27,
    borderWidth: 4, borderColor: theme.accentAlt, borderLeftColor: theme.success,
    justifyContent: 'center', alignItems: 'center', backgroundColor: theme.surfaceAlt,
  },
  progressText: { fontSize: 12, fontWeight: '800', color: theme.textPrimary },
  statCardTitle: { fontSize: 15, fontWeight: '700', color: theme.textPrimary, marginBottom: 2 },
  statCardSubtitle: { fontSize: 11, color: theme.textSecondary },

  storageCard: {
    backgroundColor: theme.surfaceAlt, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: theme.borderStrong,
  },
  storageHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  storageLabel: { fontSize: 12, color: theme.textSecondary, flex: 1 },
  storageValue: { fontSize: 12, fontWeight: '700', color: theme.accentAlt },
  progressBarBackground: { height: 6, backgroundColor: theme.surface, borderRadius: 3, overflow: 'hidden' },
  progressBarFill: { height: '100%', backgroundColor: theme.accentAlt, borderRadius: 3 },

  filtersContainer: { flexDirection: 'row', marginBottom: 20, maxHeight: 42 },
  filterChip: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, marginRight: 10,
    borderWidth: 1, borderColor: theme.borderStrong, height: 38,
  },
  filterChipActive: { backgroundColor: theme.accentAlt, borderColor: theme.accentAlt },
  filterChipText: { color: theme.textSecondary, fontSize: 13, fontWeight: '600' },
  filterChipTextActive: { color: '#FFFFFF', fontWeight: '700' },

  listHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sectionHeading: { fontSize: 16, fontWeight: '700', color: theme.textPrimary },
  sortButton: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
    borderWidth: 1, borderColor: theme.borderStrong,
  },
  sortButtonText: { fontSize: 11, color: theme.textSecondary, fontWeight: '600' },

  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyText: { color: theme.textSecondary, fontSize: 14, fontWeight: '600', marginTop: 12, textAlign: 'center' },
  emptySubtext: { color: theme.textMuted, fontSize: 12, marginTop: 6, textAlign: 'center', paddingHorizontal: 20 },

<<<<<<< HEAD
  // --- Cartes de fichiers réduites ---
  documentCard: {
    backgroundColor: theme.surface, borderRadius: 14, paddingVertical: 9, paddingHorizontal: 12,
    borderWidth: 1, borderColor: theme.borderStrong, marginBottom: 8,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  docCardLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  docIconBox: {
    width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center',
    marginRight: 10, borderWidth: 1,
  },
  docInfos: { flex: 1 },
  docTitle: { fontSize: 13, fontWeight: '700', color: theme.textPrimary, marginBottom: 1 },
  docMeta: { fontSize: 10.5, color: theme.textSecondary, marginBottom: 3 },
  docSubMetaRow: { flexDirection: 'row', alignItems: 'center' },
  fileTypeBadge: {
    backgroundColor: theme.surfaceAlt, paddingHorizontal: 6, paddingVertical: 1,
    borderRadius: 4, marginRight: 6, borderWidth: 1, borderColor: theme.borderStrong,
  },
  fileTypeText: { fontSize: 9, fontWeight: '700', color: theme.accentAlt },
  docDetailsText: { fontSize: 10, color: theme.textMuted, marginRight: 6 },

  docCardRight: { alignItems: 'flex-end', justifyContent: 'space-between' },
  topRightActions: { flexDirection: 'row', alignItems: 'center', marginBottom: 3 },
  openIconButton: {
    width: 24, height: 24, borderRadius: 7, backgroundColor: theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(8, 145, 178, 0.1)',
    justifyContent: 'center', alignItems: 'center', marginRight: 4,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
=======
  documentCard: {
    backgroundColor: theme.surface, borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: theme.borderStrong, marginBottom: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  docCardLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 10 },
  docIconBox: {
    width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center',
    marginRight: 12, borderWidth: 1,
  },
  docInfos: { flex: 1 },
  docTitle: { fontSize: 14, fontWeight: '700', color: theme.textPrimary, marginBottom: 3 },
  docMeta: { fontSize: 11, color: theme.textSecondary, marginBottom: 6 },
  docSubMetaRow: { flexDirection: 'row', alignItems: 'center' },
  fileTypeBadge: {
    backgroundColor: theme.surfaceAlt, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 4, marginRight: 8, borderWidth: 1, borderColor: theme.borderStrong,
  },
  fileTypeText: { fontSize: 9, fontWeight: '700', color: theme.accentAlt },
  docDetailsText: { fontSize: 10, color: theme.textMuted, marginRight: 8 },

  docCardRight: { alignItems: 'flex-end', justifyContent: 'space-between', height: '100%' },
  openIconButton: {
    width: 28, height: 28, borderRadius: 8, backgroundColor: theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.12)' : 'rgba(8, 145, 178, 0.1)',
    justifyContent: 'center', alignItems: 'center', marginBottom: 6,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
  statusText: { fontSize: 9, color: theme.success, fontWeight: '600' },
  moreButton: { padding: 2 },

  alertCard: {
    backgroundColor: theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.08)' : 'rgba(8, 145, 178, 0.06)', borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.3)' : 'rgba(8, 145, 178, 0.25)', marginTop: 10,
  },
  alertLeft: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  alertIconBox: {
    width: 30, height: 30, borderRadius: 8, backgroundColor: theme.mode === 'dark' ? 'rgba(56, 189, 248, 0.15)' : 'rgba(8, 145, 178, 0.12)',
    justifyContent: 'center', alignItems: 'center', marginRight: 10, marginTop: 2,
  },
  alertTitle: { fontSize: 13, fontWeight: '700', color: theme.textPrimary, marginBottom: 2 },
  alertSubtitle: { fontSize: 11, color: theme.textSecondary, lineHeight: 16 },
  manageButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.accentAlt, borderRadius: 10, paddingVertical: 10,
  },
  manageButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
<<<<<<< HEAD
});
=======
});
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
