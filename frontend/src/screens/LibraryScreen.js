import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  FlatList,
  ScrollView,
  ActivityIndicator,
  Alert,
  Image,
  BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import libraryService from '../services/libraryService';
import downloadService from '../services/downloadService';
import { useTheme } from '../context/ThemeContext';
import AppHeader from '../components/AppHeader';
import { FEATURES } from '../config/features';

// Ordre fixe de la structure académique (voir hierarchyController côté serveur).
// `child` = ce que l'on choisit à ce niveau ; `icon` sert quand il n'y a pas de logo.
const BROWSE_LEVELS = [
  { key: 'facultes',  title: 'Choisis ta faculté',   singular: 'faculté',  icon: 'business-outline' },
  { key: 'options',   title: 'Choisis ton option',   singular: 'option',   icon: 'git-branch-outline' },
  { key: 'niveaux',   title: 'Choisis ton niveau',   singular: 'niveau',   icon: 'school-outline' },
  { key: 'semestres', title: 'Choisis ton semestre', singular: 'semestre', icon: 'calendar-outline' },
  { key: 'matieres',  title: 'Choisis ton UE',       singular: 'UE',  icon: 'book-outline' },
];

export default function LibraryScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('Tous');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  const [downloadedIds, setDownloadedIds] = useState(new Set());
  const [downloadingIds, setDownloadingIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [noSubscription, setNoSubscription] = useState(false);

  // 🟢 Navigation selon la structure créée par le Super Admin :
  // Faculté → Option → Niveau → Semestre → Matière → épreuves.
  // `path` = éléments déjà choisis ; son niveau suivant se déduit de sa longueur.
  const [path, setPath] = useState([]); // [{ level, id, nom }]
  const [nodes, setNodes] = useState([]); // enfants du niveau courant
  const [nodesLoading, setNodesLoading] = useState(true);
  const currentLevel = BROWSE_LEVELS[Math.min(path.length, BROWSE_LEVELS.length - 1)];
  const atDocuments = path.length >= BROWSE_LEVELS.length; // matière choisie → on affiche les épreuves
  const isSearching = searchQuery.trim().length > 0;
  const [favoritesMode, setFavoritesMode] = useState(false); // raccourci « Mes favoris » depuis l'accueil de la bibliothèque
  const showDocs = atDocuments || isSearching || favoritesMode;

  // 🟢 Les documents s'affichent dans un ordre ALÉATOIRE (pas par date d'ajout).
  // La graine reste la même pendant la recherche / les retours sur l'écran (ordre
  // stable, rien ne saute sous le doigt) et change au "tirer pour rafraîchir".
  const seedRef = useRef(String(Date.now()));

  const matiereId = atDocuments ? path[path.length - 1].id : null;

  const loadNodes = useCallback(async () => {
    if (atDocuments) return;
    try {
      setNodesLoading(true);
      const parentId = path.length > 0 ? path[path.length - 1].id : undefined;
      const res = await libraryService.browse(currentLevel.key, parentId);
      setNodes(res.items);
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Impossible de charger la bibliothèque.');
    } finally {
      setNodesLoading(false);
    }
  }, [path, atDocuments, currentLevel.key]);

  const loadData = useCallback(async () => {
    // On ne charge les documents que dans une matière, ou en mode recherche globale.
    if (!showDocs) return;
    try {
      setLoading(true);
      const [docsRes, favRes, downloaded] = await Promise.all([
        libraryService.getDocuments({
          seed: seedRef.current,
          ...(matiereId ? { matiere: matiereId } : {}),
          ...(isSearching ? { search: searchQuery.trim() } : {}),
        }),
        libraryService.getFavorites(),
        downloadService.getDownloaded(),
      ]);
      setDocuments(docsRes.documents);
      setNoSubscription(!!docsRes.aucunAbonnementActif);
      setFavoriteIds(new Set(favRes.documents.map((d) => d._id)));
      setDownloadedIds(new Set(downloaded.map((d) => d.id)));
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Impossible de charger la bibliothèque.');
    } finally {
      setLoading(false);
    }
  }, [showDocs, matiereId, isSearching, searchQuery]);

  // Retour d'un niveau (bouton retour de l'en-tête ET bouton retour d'Android)
  const goBackOneLevel = useCallback(() => {
    if (searchQuery) { setSearchQuery(''); return true; }
    if (favoritesMode) { setFavoritesMode(false); setActiveTab('Tous'); return true; }
    if (path.length > 0) { setPath((prev) => prev.slice(0, -1)); return true; }
    return false; // à la racine : comportement normal
  }, [path.length, searchQuery, favoritesMode]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBackOneLevel);
    return () => sub.remove();
  }, [goBackOneLevel]);

  const handleOpenNode = (node) => {
    if (node.locked) {
      const msg = currentLevel.key === 'facultes' ? "Cette faculté n'est pas la tienne : tu ne peux ouvrir que ta propre faculté."
        : currentLevel.key === 'options' ? "Cette option n'est pas la tienne : tu peux ouvrir ton option et le tronc commun."
        : "Tu n'as pas accès à ce contenu pour le moment (semestre trop éloigné ou abonnement requis).";
      Alert.alert('Accès réservé', msg);
      return;
    }
    setPath((prev) => [...prev, { level: currentLevel.key, id: node._id, nom: node.nom }]);
  };

  // Recharge à chaque frappe de recherche (léger anti-rebond), ET à chaque fois que
  // l'écran redevient actif — par exemple quand on revient depuis le panneau Admin
  // après avoir ajouté un document. Sans ce 2e déclencheur, React Navigation réutilise
  // l'instance déjà montée de l'écran et ne rappelle jamais l'API.
  useFocusEffect(
    useCallback(() => {
      loadNodes();
      const timeout = setTimeout(loadData, 300);
      return () => clearTimeout(timeout);
    }, [loadNodes, loadData])
  );

  const handleToggleFavorite = async (id) => {
    // Mise à jour optimiste de l'UI
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
    try {
      await libraryService.toggleFavorite(id);
    } catch (error) {
      // On revient en arrière si l'appel échoue
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
      });
      Alert.alert('Erreur', error.message || 'Impossible de mettre à jour les favoris.');
    }
  };

  const handleDownload = async (item) => {
    if (downloadedIds.has(item._id) || downloadingIds.has(item._id)) return;
    setDownloadingIds((prev) => new Set(prev).add(item._id));
    try {
      await downloadService.download(item);
      setDownloadedIds((prev) => new Set(prev).add(item._id));
    } catch (error) {
      Alert.alert('Téléchargement impossible', error.message || 'Réessaie plus tard.');
    } finally {
      setDownloadingIds((prev) => {
        const next = new Set(prev);
        next.delete(item._id);
        return next;
      });
    }
  };

  const filteredResources = documents.filter((item) => {
    // Le niveau n'est plus un champ texte du document : il se lit dans le fil d'Ariane
    // (Faculté > Option > Niveau > Semestre > Matière) renvoyé par le serveur.
    if (activeTab === 'Mes favoris') return favoriteIds.has(item._id);
    if (activeTab === 'Récents') {
      const createdAt = new Date(item.createdAt);
      const daysAgo = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60 * 24);
      return daysAgo <= 30;
    }
    return true; // 'Tous'
  });

  const formatSize = (bytes) => {
    if (!bytes) return '—';
    const mo = bytes / (1024 * 1024);
    return `${mo.toFixed(1)} Mo`;
  };

  const handleOpenDocument = (item) => {
    if (!item.url) {
      Alert.alert('Document indisponible', "Ce document n'a pas de fichier associé.");
      return;
    }
    navigation && navigation.navigate('DocumentViewer', { url: item.url, titre: item.titre });
  };

  const renderItem = ({ item }) => {
    const isFavorite = favoriteIds.has(item._id);
    const isDownloaded = downloadedIds.has(item._id);
    const isDownloading = downloadingIds.has(item._id);
    return (
      <TouchableOpacity
        style={styles.resourceCard}
        activeOpacity={0.85}
        onPress={() => handleOpenDocument(item)}
      >
        <View style={styles.cardHeaderRow}>
          <View style={styles.resourceIconContainer}>
            <Ionicons name="document-text" size={24} color={theme.accent} />
          </View>
          <View style={styles.cardInfo}>
            <Text style={styles.resourceTitle}>{item.titre}</Text>
            <Text style={styles.resourceAuthor}>{item.auteur || 'Auteur inconnu'}  •  {item.matiere?.nom || '—'}</Text>
            <View style={styles.tagsRow}>
              {item.matiere?.semestre?.niveau?.nom ? <Text style={styles.tag}>{item.matiere.semestre.niveau.nom}</Text> : null}
              {item.matiere?.semestre?.nom ? <Text style={styles.tag}>{item.matiere.semestre.nom}</Text> : null}
              {item.chapitre?.nom ? <Text style={styles.tag}>{item.chapitre.nom}</Text> : null}
              <Text style={styles.tag}>{item.categorie}</Text>
              <Text style={styles.tag}>{formatSize(item.taille)}</Text>
              {item.annee ? <Text style={styles.tag}>{item.annee}</Text> : null}
            </View>
          </View>
        </View>
        <View style={styles.cardActions}>
          <TouchableOpacity
            style={styles.openButton}
            onPress={() => handleOpenDocument(item)}
            activeOpacity={0.8}
          >
            <Ionicons name="eye-outline" size={14} color={theme.accent} style={{ marginRight: 4 }} />
            <Text style={styles.openButtonText}>Ouvrir</Text>
          </TouchableOpacity>
          <View style={styles.actionButtonsRight}>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => handleDownload(item)}
              activeOpacity={0.8}
              disabled={isDownloading}
            >
              {isDownloading ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Ionicons
                  name={isDownloaded ? 'checkmark-circle' : 'cloud-download-outline'}
                  size={18}
                  color={isDownloaded ? theme.success : theme.textSecondary}
                />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => handleToggleFavorite(item._id)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={isFavorite ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={isFavorite ? theme.accent : theme.textSecondary}
              />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const headerTitle = isSearching ? 'Recherche' : favoritesMode ? 'Mes favoris' : path[path.length - 1]?.nom;
  const headerSubtitle = path.length > 0 && !isSearching && !favoritesMode ? path.slice(0, -1).map((p) => p.nom).join(' › ') || 'Bibliothèque' : 'Bibliothèque';

  const renderNode = ({ item }) => {
    if (item.spacer) return <View style={{ flex: 1 }} />; // case vide : garde la dernière carte à demi-largeur
    const isFaculty = currentLevel.key === 'facultes';
    const count = item.documentCount || 0;
    const countLabel = `${count} épreuve${count > 1 ? 's' : ''}`;
    if (isFaculty) {
      return (
        <TouchableOpacity style={styles.facultyCard} activeOpacity={0.85} onPress={() => handleOpenNode(item)}>
          <View style={styles.facultyLogoTile}>
            {item.logoUrl ? (
              <Image source={{ uri: item.logoUrl }} style={styles.facultyLogo} resizeMode="contain" />
            ) : (
              <Ionicons name="business-outline" size={34} color={theme.accent} />
            )}
          </View>
          <Text style={styles.facultyName} numberOfLines={2}>{item.nom}</Text>
          <Text style={styles.facultyCount}>{countLabel}</Text>
        </TouchableOpacity>
      );
    }
    return (
      <TouchableOpacity style={[styles.nodeRow, item.locked && styles.nodeRowLocked]} activeOpacity={0.85} onPress={() => handleOpenNode(item)}>
        <View style={styles.nodeIcon}>
          <Ionicons name={item.locked ? 'lock-closed-outline' : currentLevel.icon} size={20} color={item.locked ? theme.textMuted : theme.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.nodeName} numberOfLines={2}>{item.nom}</Text>
          <Text style={styles.nodeCount}>{item.locked ? 'Accès réservé' : countLabel}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.container, isMenuOpen && styles.containerDimmed]}>
      {path.length > 0 || isSearching || favoritesMode ? (
        <AppHeader variant="back" title={headerTitle} subtitle={headerSubtitle} onBack={goBackOneLevel} />
      ) : (
        <AppHeader
          variant="root"
          rightActions={[
            { key: 'downloads', icon: 'cloud-download-outline', onPress: () => navigation && navigation.navigate('Downloads') },
            { key: 'notifications', icon: 'notifications-outline', showDot: true, onPress: () => navigation && navigation.navigate('NotificationsSettings') },
            { key: 'profile', icon: 'person', onPress: () => navigation && navigation.navigate('Profile') },
          ]}
        />
      )}

      <View style={styles.fixedHeader}>
        {path.length === 0 && !isSearching && !favoritesMode ? (
          <View style={styles.pageTitleContainer}>
            <Text style={styles.mainTitle}>Bibliothèque</Text>
            <Text style={styles.subtitle}>Choisis ta faculté pour accéder aux épreuves de ton parcours.</Text>
          </View>
        ) : null}

        <View style={styles.searchRow}>
          <View style={styles.searchWrapper}>
            <Ionicons name="search-outline" size={18} color={theme.textMuted} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Rechercher une épreuve, une UE, un auteur..."
              placeholderTextColor={theme.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>
        </View>

        {!showDocs && path.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.crumbRow} style={styles.crumbScroll}>
            <TouchableOpacity onPress={() => setPath([])}><Text style={styles.crumbText}>Facultés</Text></TouchableOpacity>
            {path.map((p, idx) => (
              <View key={p.id} style={styles.crumbItem}>
                <Ionicons name="chevron-forward" size={12} color={theme.textMuted} style={{ marginHorizontal: 4 }} />
                <TouchableOpacity onPress={() => setPath((prev) => prev.slice(0, idx + 1))}>
                  <Text style={[styles.crumbText, idx === path.length - 1 && styles.crumbActive]}>{p.nom}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        ) : null}

        {showDocs ? (
          <>
            <View style={styles.filtersScrollContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterTabsRow}>
                {[
                  { label: 'Tous', icon: 'grid-outline' },
                  { label: 'Mes favoris', icon: 'bookmark-outline' },
                  { label: 'Récents', icon: 'time-outline' },
                ].map((tab) => (
                  <TouchableOpacity
                    key={tab.label}
                    style={[styles.filterTab, activeTab === tab.label && styles.filterTabActive]}
                    onPress={() => setActiveTab(tab.label)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name={tab.icon} size={14} color={activeTab === tab.label ? (theme.mode === 'dark' ? '#070b14' : '#FFFFFF') : theme.accent} style={{ marginRight: 6 }} />
                    <Text style={[styles.filterTabText, activeTab === tab.label && styles.filterTabActiveText]}>{tab.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Épreuves ({filteredResources.length})</Text>
            </View>
          </>
        ) : (
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>{currentLevel.title}</Text>
            {path.length === 0 ? (
              <TouchableOpacity onPress={() => { setFavoritesMode(true); setActiveTab('Mes favoris'); }} style={styles.favShortcut} activeOpacity={0.8}>
                <Ionicons name="bookmark-outline" size={14} color={theme.accent} />
                <Text style={styles.favShortcutText}>Mes favoris</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>

      {showDocs ? (
        loading ? (
          <View style={styles.emptyContainer}><ActivityIndicator color={theme.accent} size="large" /></View>
        ) : (
          <FlatList
            key="docs"
            data={filteredResources}
            keyExtractor={(item) => item._id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContainer}
            showsVerticalScrollIndicator={false}
            onRefresh={() => { seedRef.current = String(Date.now()); loadData(); }}
            refreshing={loading}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Ionicons name={noSubscription ? 'lock-closed-outline' : 'search-outline'} size={48} color={theme.textMuted} />
                <Text style={styles.emptyText}>
                  {noSubscription
                    ? (FEATURES.SUBSCRIPTIONS_FOR_STUDENTS ? 'Aucun abonnement actif' : 'Aucune ressource disponible')
                    : 'Aucune épreuve trouvée'}
                </Text>
                {noSubscription ? (
                  FEATURES.SUBSCRIPTIONS_FOR_STUDENTS ? (
                    <>
                      <Text style={styles.emptySubText}>
                        L'accès aux documents se fait par semestre. Souscris à un abonnement pour débloquer les ressources de ton semestre.
                      </Text>
                      <TouchableOpacity style={styles.subscribeCta} onPress={() => navigation && navigation.navigate('Subscription')}>
                        <Text style={styles.subscribeCtaText}>Voir les abonnements</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <Text style={styles.emptySubText}>
                      Les ressources de ton semestre ne sont pas encore disponibles. Reviens bientôt !
                    </Text>
                  )
                ) : null}
              </View>
            }
          />
        )
      ) : nodesLoading ? (
        <View style={styles.emptyContainer}><ActivityIndicator color={theme.accent} size="large" /></View>
      ) : (
        <FlatList
          key={currentLevel.key === 'facultes' ? 'grid' : 'list'}
          numColumns={currentLevel.key === 'facultes' ? 2 : 1}
          columnWrapperStyle={currentLevel.key === 'facultes' ? styles.gridRow : undefined}
          data={currentLevel.key === 'facultes' && nodes.length % 2 === 1 ? [...nodes, { _id: '__spacer', spacer: true }] : nodes}
          keyExtractor={(item) => item._id}
          renderItem={renderNode}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          onRefresh={loadNodes}
          refreshing={nodesLoading}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="folder-open-outline" size={48} color={theme.textMuted} />
              <Text style={styles.emptyText}>Aucune {currentLevel.singular} disponible pour le moment.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const getStyles = (theme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  containerDimmed: { backgroundColor: theme.mode === 'dark' ? '#04060b' : theme.background },
  fixedHeader: {
    backgroundColor: theme.background, paddingHorizontal: 16, paddingTop: 10,
    borderBottomWidth: 1, borderBottomColor: theme.border, zIndex: 10,
  },
  pageTitleContainer: { marginBottom: 12 },
  mainTitle: { fontSize: 24, fontWeight: 'bold', color: theme.textPrimary, marginBottom: 2 },
  subtitle: { fontSize: 11, color: theme.textSecondary, lineHeight: 15 },
  searchRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  searchWrapper: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface,
    borderRadius: 12, borderWidth: 1, borderColor: theme.border, paddingHorizontal: 12, height: 42, marginRight: 8,
  },
  searchIcon: { marginRight: 8 },
  searchInput: { flex: 1, color: theme.textPrimary, fontSize: 12 },
  filterButton: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: theme.surface,
    borderWidth: 1, borderColor: theme.border, justifyContent: 'center', alignItems: 'center',
  },
  filtersScrollContainer: { marginBottom: 12 },
  filterTabsRow: { flexDirection: 'row', gap: 8 },
  filterTab: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: 20, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
  },
  filterTabActive: { backgroundColor: theme.accent, borderColor: theme.accent },
  filterTabText: { color: theme.accent, fontSize: 12, fontWeight: '600' },
  filterTabActiveText: { color: theme.mode === 'dark' ? '#070b14' : '#FFFFFF', fontWeight: 'bold' },
  crumbScroll: { marginBottom: 10, maxHeight: 30 },
  crumbRow: { flexDirection: 'row', alignItems: 'center' },
  crumbItem: { flexDirection: 'row', alignItems: 'center' },
  crumbText: { color: theme.textMuted, fontSize: 12, fontWeight: '600' },
  crumbActive: { color: theme.accent },
  favShortcut: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  favShortcutText: { color: theme.accent, fontSize: 12, fontWeight: '600' },
  gridRow: { gap: 12 },
  facultyCard: {
    flex: 1, backgroundColor: theme.surface, borderRadius: 16, borderWidth: 1, borderColor: theme.border,
    padding: 14, marginBottom: 12, alignItems: 'center',
  },
  // Tuile blanche derrière le logo : les logos sont presque toujours dessinés pour un fond clair.
  facultyLogoTile: {
    width: 84, height: 84, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.border,
    justifyContent: 'center', alignItems: 'center', marginBottom: 10, overflow: 'hidden',
  },
  facultyLogo: { width: 68, height: 68 },
  facultyName: { fontSize: 13, fontWeight: 'bold', color: theme.textPrimary, textAlign: 'center', minHeight: 34 },
  facultyCount: { fontSize: 11, color: theme.textSecondary, marginTop: 4 },
  nodeRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface, borderRadius: 14,
    borderWidth: 1, borderColor: theme.border, padding: 14, marginBottom: 10,
  },
  nodeRowLocked: { opacity: 0.6 },
  nodeIcon: {
    width: 40, height: 40, borderRadius: 11, backgroundColor: theme.surfaceAlt,
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  nodeName: { fontSize: 14, fontWeight: '600', color: theme.textPrimary },
  nodeCount: { fontSize: 11, color: theme.textSecondary, marginTop: 2 },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { fontSize: 14, fontWeight: 'bold', color: theme.textPrimary },
  listContainer: { padding: 16, paddingBottom: 110 },
  resourceCard: { backgroundColor: theme.surface, borderRadius: 14, borderWidth: 1, borderColor: theme.border, padding: 14, marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', marginBottom: 10 },
  resourceIconContainer: {
    width: 42, height: 42, borderRadius: 10, backgroundColor: theme.mode === 'dark' ? 'rgba(0, 242, 254, 0.1)' : 'rgba(0, 150, 199, 0.12)',
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  cardInfo: { flex: 1 },
  resourceTitle: { fontSize: 14, fontWeight: 'bold', color: theme.textPrimary, marginBottom: 4 },
  resourceAuthor: { fontSize: 11, color: theme.textSecondary, marginBottom: 8 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { fontSize: 10, backgroundColor: theme.surfaceAlt, color: theme.textSecondary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, overflow: 'hidden' },
  cardActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 },
  openButton: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingRight: 8 },
  openButtonText: { color: theme.accent, fontSize: 12, fontWeight: '600' },
  actionButtonsRight: { flexDirection: 'row', gap: 12 },
  iconButton: { padding: 4 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  emptyText: { color: theme.textMuted, fontSize: 14, marginTop: 10 },
  emptySubText: { color: theme.textMuted, fontSize: 12, marginTop: 6, textAlign: 'center', paddingHorizontal: 30, lineHeight: 17 },
  subscribeCta: { backgroundColor: theme.accent, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 11, marginTop: 16 },
  subscribeCtaText: { color: theme.mode === 'dark' ? '#070b14' : '#FFFFFF', fontSize: 13, fontWeight: 'bold' },
});
