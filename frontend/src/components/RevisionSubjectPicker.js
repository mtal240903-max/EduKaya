import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, FlatList, ScrollView,
  ActivityIndicator, Alert, Image, BackHandler, SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import revisionService from '../services/revisionService';
import { useTheme } from '../context/ThemeContext';

// Ordre fixe de la structure académique créée par le Super Admin.
const LEVELS = [
  { key: 'facultes',  title: 'Choisis ta faculté',   singular: 'faculté',  icon: 'business-outline' },
  { key: 'options',   title: 'Choisis ton option',   singular: 'option',   icon: 'git-branch-outline' },
  { key: 'niveaux',   title: 'Choisis ton niveau',   singular: 'niveau',   icon: 'school-outline' },
  { key: 'semestres', title: 'Choisis ton semestre', singular: 'semestre', icon: 'calendar-outline' },
  { key: 'matieres',  title: 'Choisis la matière à réviser', singular: 'matière', icon: 'book-outline' },
];

// 🟢 Sélecteur d'UE pour la Révision : Faculté → Option → Niveau → Semestre → UE.
//   onSelect(null)                       → « Toutes mes UE »
//   onSelect({ _id, nom, path })         → une UE précise (path = « FSA › Zootechnie › L2 › S3 »)
//   onClose()                            → fermer sans rien changer
export default function RevisionSubjectPicker({ onSelect, onClose }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const [path, setPath] = useState([]); // [{ id, nom }]
  const [nodes, setNodes] = useState([]);
  const [loading, setLoading] = useState(true);

  const level = LEVELS[path.length];
  const parentId = path.length > 0 ? path[path.length - 1].id : undefined;

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const res = await revisionService.browse(level.key, parentId);
      setNodes(res.items);
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Impossible de charger les UE.');
    } finally {
      setLoading(false);
    }
  }, [level.key, parentId]);

  useEffect(() => { load(); }, [load]);

  const goBack = useCallback(() => {
    if (path.length > 0) setPath((prev) => prev.slice(0, -1));
    else onClose();
    return true; // on gère nous-mêmes le bouton retour d'Android
  }, [path.length, onClose]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);

  const handlePress = (node) => {
    if (node.locked) {
      const msg = level.key === 'facultes' ? "Cette faculté n'est pas la tienne : tu ne peux ouvrir que ta propre faculté."
        : level.key === 'options' ? "Cette option n'est pas la tienne : tu peux ouvrir ton option et le tronc commun."
        : "Tu n'as pas accès à ce contenu pour le moment (semestre trop éloigné ou abonnement requis).";
      Alert.alert('Accès réservé', msg);
      return;
    }
    if (level.key === 'matieres') {
      if (!node.questionCount) {
        Alert.alert('Pas encore de questions', "Cette UE n'a pas encore de questions de révision.");
        return;
      }
      onSelect({ _id: node._id, nom: node.nom, path: path.map((p) => p.nom).join(' › ') });
      return;
    }
    setPath((prev) => [...prev, { id: node._id, nom: node.nom }]);
  };

  const renderNode = ({ item }) => {
    const count = item.questionCount || 0;
    const empty = count === 0;
    return (
      <TouchableOpacity
        style={[styles.row, (item.locked || (level.key === 'matieres' && empty)) && styles.rowDim]}
        activeOpacity={0.85}
        onPress={() => handlePress(item)}
      >
        <View style={[styles.iconTile, item.logoUrl && styles.logoTile]}>
          {item.logoUrl ? (
            <Image source={{ uri: item.logoUrl }} style={styles.logo} resizeMode="contain" />
          ) : (
            <Ionicons name={item.locked ? 'lock-closed-outline' : level.icon} size={20} color={item.locked ? theme.textMuted : theme.accent} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={2}>{item.nom}</Text>
          <Text style={styles.count}>{item.locked ? 'Accès réservé' : `${count} question${count > 1 ? 's' : ''}`}</Text>
        </View>
        {level.key !== 'matieres' ? <Ionicons name="chevron-forward" size={16} color={theme.textMuted} /> : null}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={goBack} style={styles.backBtn} accessibilityLabel="Retour">
          <Ionicons name="arrow-back" size={20} color={theme.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{level.title}</Text>
          {path.length > 0 ? <Text style={styles.headerSub} numberOfLines={1}>{path.map((p) => p.nom).join(' › ')}</Text> : null}
        </View>
      </View>

      {path.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.crumbScroll} contentContainerStyle={styles.crumbRow}>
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

      {loading ? (
        <View style={styles.center}><ActivityIndicator color={theme.accentAlt} size="large" /></View>
      ) : (
        <FlatList
          data={nodes}
          keyExtractor={(item) => item._id}
          renderItem={renderNode}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            path.length === 0 ? (
              <TouchableOpacity style={[styles.row, styles.allRow]} activeOpacity={0.85} onPress={() => onSelect(null)}>
                <View style={styles.iconTile}><Ionicons name="layers-outline" size={20} color={theme.accent} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>Toutes mes UE</Text>
                  <Text style={styles.count}>Mélange les questions de tout ce à quoi tu as accès</Text>
                </View>
              </TouchableOpacity>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="folder-open-outline" size={44} color={theme.textMuted} />
              <Text style={styles.emptyText}>Aucune {level.singular} disponible pour le moment.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const getStyles = (theme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.border },
  backBtn: { width: 38, height: 38, borderRadius: 11, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  headerTitle: { fontSize: 16, fontWeight: '700', color: theme.textPrimary },
  headerSub: { fontSize: 11, color: theme.textSecondary, marginTop: 2 },
  crumbScroll: { maxHeight: 36, borderBottomWidth: 1, borderBottomColor: theme.border },
  crumbRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 9 },
  crumbItem: { flexDirection: 'row', alignItems: 'center' },
  crumbText: { color: theme.textMuted, fontSize: 12, fontWeight: '600' },
  crumbActive: { color: theme.accent },
  list: { padding: 16, paddingBottom: 60 },
  center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  emptyText: { color: theme.textSecondary, fontSize: 13, marginTop: 12, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surface, borderRadius: 14, borderWidth: 1, borderColor: theme.border, padding: 14, marginBottom: 10 },
  allRow: { borderColor: theme.accent },
  rowDim: { opacity: 0.55 },
  iconTile: { width: 42, height: 42, borderRadius: 11, backgroundColor: theme.surfaceAlt, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  logoTile: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.border, overflow: 'hidden' },
  logo: { width: 34, height: 34 },
  name: { fontSize: 14, fontWeight: '600', color: theme.textPrimary },
  count: { fontSize: 11, color: theme.textSecondary, marginTop: 2 },
});
