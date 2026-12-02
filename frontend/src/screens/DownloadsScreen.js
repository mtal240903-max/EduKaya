import React, { useState, useCallback, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  Alert,
  ActivityIndicator,
  Dimensions,
  Trash2,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Download,
  FileText,
  HardDrive,
  CheckCircle2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Layers,
  Calendar,
  BookOpen,
} from 'lucide-react-native';
import downloadService from '../services/downloadService';
import { useTheme } from '../context/ThemeContext';
import AppHeader from '../components/AppHeader';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const MAX_DOWNLOADS = 20;
const MAX_STORAGE_BYTES = 5 * 1024 * 1024 * 1024; // 5 Go

const formatSize = (bytes) => {
  if (!bytes) return '0 Mo';
  const mo = bytes / (1024 * 1024);
  if (mo >= 1024) return `${(mo / 1024).toFixed(2)} Go`;
  return `${mo.toFixed(1)} Mo`;
};

const formatDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR');
};

export default function DownloadsScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const [selectedFilter, setSelectedFilter] = useState('Tous');
  const [files, setFiles] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadFiles = useCallback(async () => {
    try {
      const downloaded = await downloadService.getDownloaded();
      setFiles(downloaded || []);
      setActiveIndex(0);
    } catch (error) {
      Alert.alert('Erreur', "Impossible de charger les téléchargements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadFiles();
    }, [loadFiles])
  );

  const filteredFiles = files.filter((item) => {
    if (selectedFilter === 'Tous') return true;
    if (selectedFilter === 'Cours') return (item.categorie || '').toLowerCase().includes('cours');
    if (selectedFilter === 'Exercices') return (item.categorie || '').toLowerCase().includes('exercice');
    return true;
  });

  useEffect(() => {
    if (activeIndex >= filteredFiles.length) {
      setActiveIndex(Math.max(0, filteredFiles.length - 1));
    }
  }, [filteredFiles.length, activeIndex]);

  const currentFile = filteredFiles[activeIndex] || null;

  const handleOpen = (item) => {
    if (!item) return;
    navigation &&
      navigation.navigate('DocumentViewer', {
        url: item.url,
        titre: item.titre,
        localUri: item.localUri,
      });
  };

  const handleRemove = (item) => {
    if (!item) return;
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

  const handlePrev = () => {
    if (filteredFiles.length === 0) return;
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : filteredFiles.length - 1));
  };

  const handleNext = () => {
    if (filteredFiles.length === 0) return;
    setActiveIndex((prev) => (prev < filteredFiles.length - 1 ? prev + 1 : 0));
  };

  const totalSize = files.reduce((sum, f) => sum + (f.taille || 0), 0);
  const storageRatio = Math.min(totalSize / MAX_STORAGE_BYTES, 1);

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

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* En-tête compact pour laisser tout l'espace au fichier */}
          <View style={styles.headerRow}>
            <View style={styles.titleRow}>
              <Download color={theme.accentAlt} size={24} />
              <Text style={styles.title}>Téléchargements</Text>
            </View>
            <View style={styles.storagePill}>
              <HardDrive color={theme.accentAlt} size={14} />
              <Text style={styles.storagePillText}>
                {files.length}/{MAX_DOWNLOADS} • {formatSize(totalSize)}
              </Text>
            </View>
          </View>

          <View style={styles.progressBarBackground}>
            <View style={[styles.progressBarFill, { width: `${storageRatio * 100}%` }]} />
          </View>

          {/* Filtres */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filtersContainer}
            contentContainerStyle={styles.filtersContent}
          >
            {['Tous', 'Cours', 'Exercices'].map((filter) => {
              const isActive = selectedFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  style={[styles.filterChip, isActive && styles.filterChipActive]}
                  onPress={() => {
                    setSelectedFilter(filter);
                    setActiveIndex(0);
                  }}
                >
                  <Layers
                    color={isActive ? '#FFFFFF' : theme.textSecondary}
                    size={14}
                    style={{ marginRight: 6 }}
                  />
                  <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                    {filter}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Barre de navigation entre fichiers (1 seul fichier visible à la fois) */}
          {!loading && filteredFiles.length > 0 && (
            <View style={styles.pagerRow}>
              <TouchableOpacity style={styles.pagerBtn} onPress={handlePrev}>
                <ChevronLeft color={theme.textPrimary} size={20} />
                <Text style={styles.pagerBtnText}>Précédent</Text>
              </TouchableOpacity>

              <Text style={styles.pagerCounter}>
                Fichier {activeIndex + 1} / {filteredFiles.length}
              </Text>

              <TouchableOpacity style={styles.pagerBtn} onPress={handleNext}>
                <Text style={styles.pagerBtnText}>Suivant</Text>
                <ChevronRight color={theme.textPrimary} size={20} />
              </TouchableOpacity>
            </View>
          )}

          {/* Zone principale : un seul fichier en très grande taille */}
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={theme.accentAlt} />
            </View>
          ) : !currentFile ? (
            <View style={styles.emptyState}>
              <Download color={theme.borderStrong} size={48} />
              <Text style={styles.emptyText}>Aucun document téléchargé pour l'instant.</Text>
              <Text style={styles.emptySubtext}>
                Va dans la Bibliothèque et appuie sur l'icône de téléchargement d'un document.
              </Text>
            </View>
          ) : (
            <View style={styles.singleFileCard}>
              <View style={styles.badgeTopRow}>
                <View style={styles.fileTypeBadge}>
                  <Text style={styles.fileTypeText}>{currentFile.categorie || 'Document'}</Text>
                </View>
                <View style={styles.statusRow}>
                  <CheckCircle2 color={theme.success} size={15} style={{ marginRight: 5 }} />
                  <Text style={styles.statusText}>Disponible hors ligne</Text>
                </View>
              </View>

              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => handleOpen(currentFile)}
                style={styles.heroPreviewBox}
              >
                <View
                  style={[
                    styles.largeIconCircle,
                    {
                      backgroundColor:
                        theme.mode === 'dark'
                          ? 'rgba(56, 189, 248, 0.14)'
                          : 'rgba(8, 145, 178, 0.12)',
                      borderColor:
                        theme.mode === 'dark'
                          ? 'rgba(56, 189, 248, 0.4)'
                          : 'rgba(8, 145, 178, 0.35)',
                    },
                  ]}
                >
                  <FileText color={theme.accentAlt} size={76} />
                </View>
                <Text style={styles.heroTapHint}>Appuyer pour ouvrir en plein écran</Text>
              </TouchableOpacity>

              <View style={styles.heroDetails}>
                <Text style={styles.docTitleLarge} numberOfLines={3}>
                  {currentFile.titre}
                </Text>

                <View style={styles.metaLine}>
                  <BookOpen color={theme.accentAlt} size={16} style={{ marginRight: 6 }} />
                  <Text style={styles.docMetaLarge}>
                    {[currentFile.matiere, currentFile.niveau, currentFile.semestre]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                </View>

                <View style={styles.infoGrid}>
                  <View style={styles.infoBox}>
                    <Text style={styles.infoLabel}>Taille</Text>
                    <Text style={styles.infoValue}>{formatSize(currentFile.taille)}</Text>
                  </View>
                  <View style={styles.infoBox}>
                    <Text style={styles.infoLabel}>Téléchargé le</Text>
                    <View style={styles.dateInline}>
                      <Calendar color={theme.textSecondary} size={13} style={{ marginRight: 4 }} />
                      <Text style={styles.infoValue}>{formatDate(currentFile.downloadedAt)}</Text>
                    </View>
                  </View>
                </View>
              </View>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={styles.primaryOpenButton}
                  onPress={() => handleOpen(currentFile)}
                >
                  <Eye color="#FFFFFF" size={20} style={{ marginRight: 8 }} />
                  <Text style={styles.primaryOpenText}>Ouvrir le fichier</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.deleteButton}
                  onPress={() => handleRemove(currentFile)}
                >
                  <Trash2 color="#EF4444" size={20} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const getStyles = (theme) =>
  StyleSheet.create({
    container: { flex: 1 },
    safeArea: { flex: 1 },
    scrollContent: {
      paddingHorizontal: 16,
      paddingBottom: 32,
      flexGrow: 1,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 4,
      marginBottom: 8,
    },
    titleRow: { flexDirection: 'row', alignItems: 'center' },
    title: {
      fontSize: 22,
      fontWeight: '800',
      color: theme.textPrimary,
      marginLeft: 8,
    },
    storagePill: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    storagePillText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.textSecondary,
      marginLeft: 5,
    },
    progressBarBackground: {
      height: 5,
      backgroundColor: theme.surface,
      borderRadius: 3,
      overflow: 'hidden',
      marginBottom: 12,
    },
    progressBarFill: {
      height: '100%',
      backgroundColor: theme.accentAlt,
      borderRadius: 3,
    },
    filtersContainer: { maxHeight: 40, marginBottom: 12 },
    filtersContent: { alignItems: 'center' },
    filterChip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      marginRight: 10,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    filterChipActive: {
      backgroundColor: theme.accentAlt,
      borderColor: theme.accentAlt,
    },
    filterChipText: {
      color: theme.textSecondary,
      fontSize: 13,
      fontWeight: '600',
    },
    filterChipTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    pagerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    pagerBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.surface,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    pagerBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.textPrimary,
      marginHorizontal: 4,
    },
    pagerCounter: {
      fontSize: 13,
      fontWeight: '800',
      color: theme.accentAlt,
    },
    centerBox: {
      flex: 1,
      minHeight: SCREEN_HEIGHT * 0.55,
      justifyContent: 'center',
      alignItems: 'center',
    },
    emptyState: {
      minHeight: SCREEN_HEIGHT * 0.55,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    emptyText: {
      color: theme.textSecondary,
      fontSize: 15,
      fontWeight: '700',
      marginTop: 14,
      textAlign: 'center',
    },
    emptySubtext: {
      color: theme.textMuted,
      fontSize: 13,
      marginTop: 8,
      textAlign: 'center',
      lineHeight: 19,
    },
    singleFileCard: {
      width: SCREEN_WIDTH - 32,
      minHeight: SCREEN_HEIGHT * 0.62,
      backgroundColor: theme.surface,
      borderRadius: 24,
      padding: 20,
      borderWidth: 1,
      borderColor: theme.borderStrong,
      justifyContent: 'space-between',
    },
    badgeTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    fileTypeBadge: {
      backgroundColor: theme.surfaceAlt,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    fileTypeText: {
      fontSize: 12,
      fontWeight: '800',
      color: theme.accentAlt,
    },
    statusRow: { flexDirection: 'row', alignItems: 'center' },
    statusText: {
      fontSize: 12,
      color: theme.success,
      fontWeight: '700',
    },
    heroPreviewBox: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 24,
    },
    largeIconCircle: {
      width: 144,
      height: 144,
      borderRadius: 36,
      borderWidth: 1.5,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 12,
    },
    heroTapHint: {
      fontSize: 12,
      color: theme.textMuted,
      fontWeight: '600',
    },
    heroDetails: {
      marginBottom: 16,
    },
    docTitleLarge: {
      fontSize: 22,
      fontWeight: '800',
      color: theme.textPrimary,
      lineHeight: 28,
      marginBottom: 10,
    },
    metaLine: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 14,
    },
    docMetaLarge: {
      fontSize: 14,
      color: theme.textSecondary,
      fontWeight: '600',
      flex: 1,
    },
    infoGrid: {
      flexDirection: 'row',
      gap: 10,
    },
    infoBox: {
      flex: 1,
      backgroundColor: theme.surfaceAlt,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.borderStrong,
    },
    infoLabel: {
      fontSize: 11,
      color: theme.textMuted,
      marginBottom: 4,
    },
    infoValue: {
      fontSize: 14,
      fontWeight: '800',
      color: theme.textPrimary,
    },
    dateInline: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    actionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    primaryOpenButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.accentAlt,
      paddingVertical: 15,
      borderRadius: 16,
    },
    primaryOpenText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
    },
    deleteButton: {
      width: 52,
      height: 52,
      borderRadius: 16,
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      borderWidth: 1,
      borderColor: 'rgba(239, 68, 68, 0.35)',
      justifyContent: 'center',
      alignItems: 'center',
    },
  });