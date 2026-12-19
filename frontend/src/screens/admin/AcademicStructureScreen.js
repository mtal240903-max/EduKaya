import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import hierarchyService from '../../services/hierarchyService';

// Ordre fixe de l'arborescence académique — voir le document conceptuel validé.
const LEVELS = [
  { key: 'facultes', label: 'Faculté', labelPlural: 'Facultés' },
  { key: 'options', label: 'Option', labelPlural: 'Options' },
  { key: 'niveaux', label: 'Niveau', labelPlural: 'Niveaux' },
  { key: 'semestres', label: 'Semestre', labelPlural: 'Semestres' },
  { key: 'matieres', label: 'UE', labelPlural: 'UE' },
];
// Sous une UE : deux sortes d'éléments, au choix (onglets) — les ECU (crédits, pondérations)
// et les chapitres (rangement des documents).
const UE_CHILDREN = {
  ecus: { key: 'ecus', label: 'ECU', labelPlural: 'ECU' },
  chapitres: { key: 'chapitres', label: 'Chapitre', labelPlural: 'Chapitres' },
};

// Sous une option de Master : les niveaux ET les spécialités (onglets).
const OPTION_CHILDREN = {
  niveaux: { key: 'niveaux', label: 'Niveau', labelPlural: 'Niveaux' },
  specialites: { key: 'specialites', label: 'Spécialité', labelPlural: 'Spécialités' },
};

// Champs numériques réglables par niveau (voir hierarchyController côté serveur).
const EXTRA_FIELDS = {
  options: [
    { key: 'troncCommun', label: 'Option « Tronc commun » (ouverte à toute la faculté)', type: 'bool' },
    { key: 'master', label: 'Option de Master (autre cycle : S1 à S4, sans le tronc commun)', type: 'bool' },
  ],
  niveaux: [{ key: 'master', label: 'Niveau de Master (jamais visible par la Licence)', type: 'bool' }],
  facultes: [{ key: 'seuilValidation', label: 'Seuil de validation d’une UE (/20)', placeholder: '10' }],
  semestres: [{ key: 'numero', label: 'N° du semestre dans le cursus (1 à 6 en Licence, 1 à 4 en Master)', placeholder: '1' }],
  matieres: [{ key: 'credits', label: 'Crédits (seulement si l’UE n’a aucun ECU)', placeholder: '0', onlyIf: (item) => !item.ecuCount }],
  ecus: [
    { key: 'credits', label: 'Crédits', placeholder: '1' },
    { key: 'poidsTD', label: 'Pondération TD (%)', placeholder: '40' },
    { key: 'poidsDevoir', label: 'Pondération Devoir (%)', placeholder: '60' },
  ],
};

// Petite ligne de résumé affichée sous le nom de chaque élément.
function summaryOf(levelKey, item, specNames = {}) {
  if (levelKey === 'options') return item.troncCommun ? { text: 'Tronc commun · ouvert à toute la faculté' } : item.master ? { text: 'Master · semestres S1 à S4' } : null;
  if (levelKey === 'niveaux') return item.master || /^\s*master\b/i.test(item.nom || '') ? { text: 'Cycle Master' } : { text: 'Cycle Licence (sauf si l’option est de Master)' };
  if (levelKey === 'facultes') return { text: `Seuil de validation : ${item.seuilValidation ?? 10}/20` };
  if (levelKey === 'semestres') {
    const total = item.creditsTotal || 0;
    const num = item.numero ? `S${item.numero} · ` : 'N° de semestre non défini · ';
    // Master : chaque spécialité = UE communes + ses UE propres, et vise 30.
    if (item.parSpecialite && item.parSpecialite.length) {
      const parts = item.parSpecialite.map((x) => `${specNames[x._id] || 'Spécialité'} : ${x.credits}/30`);
      return { text: `${num}communes ${item.creditsCommun || 0} cr. · ${parts.join(' · ')}`, warn: !item.numero || item.parSpecialite.some((x) => x.credits !== 30) };
    }
    return { text: `${num}${total}/30 crédits`, warn: total !== 30 || !item.numero };
  }
  if (levelKey === 'matieres') {
    const sp = item.specialites && item.specialites.length ? ` · ${item.specialites.map((id) => specNames[id] || 'Spécialité').join(', ')}` : (Object.keys(specNames).length ? ' · Commune' : '');
    return { text: `${item.creditsTotal || 0} crédit(s) · ${item.ecuCount || 0} ECU${sp}` };
  }
  if (levelKey === 'specialites') return { text: 'Spécialité de Master' };
  if (levelKey === 'ecus') return { text: `${item.credits} crédit(s) · TD ${item.poidsTD}% / Devoir ${item.poidsDevoir}%` };
  return null;
}

// Convertit les champs texte en nombres. Un champ vide est ignoré (le serveur garde la valeur
// existante ou le défaut), sauf le n° de semestre en modification : vide = on l'efface.
function toNumbers(raw, fields = [], clearEmptyNumero = false) {
  const out = {};
  fields.forEach(({ key }) => {
    const v = raw?.[key];
    if (fields.find((f) => f.key === key)?.type === 'bool') { if (v !== undefined) out[key] = !!v; return; }
    if (v === undefined || v === null || String(v).trim() === '') {
      if (clearEmptyNumero && key === 'numero' && v !== undefined) out[key] = '';
      return;
    }
    out[key] = Number(String(v).replace(',', '.'));
  });
  return out;
}

// Zone de saisie des champs numériques (ajout et modification).
function ExtraInputs({ fields, values, onChange, item }) {
  const shown = (fields || []).filter((f) => !f.onlyIf || !item || f.onlyIf(item));
  if (shown.length === 0) return null;
  return (
    <View style={{ marginTop: 8 }}>
      {shown.map((f) => f.type === 'bool' ? (
        <TouchableOpacity
          key={f.key}
          style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}
          onPress={() => onChange({ ...values, [f.key]: !values?.[f.key] })}
        >
          <Ionicons name={values?.[f.key] ? 'checkbox' : 'square-outline'} size={20} color="#00f2fe" />
          <Text style={[styles.extraLabel, { marginLeft: 8, marginBottom: 0 }]}>{f.label}</Text>
        </TouchableOpacity>
      ) : (
        <View key={f.key} style={{ marginBottom: 8 }}>
          <Text style={styles.extraLabel}>{f.label}</Text>
          <TextInput
            style={styles.addInput}
            value={values?.[f.key] === undefined || values?.[f.key] === null ? '' : String(values[f.key])}
            onChangeText={(t) => onChange({ ...values, [f.key]: t })}
            placeholder={f.placeholder}
            placeholderTextColor="#64748b"
            keyboardType="decimal-pad"
          />
        </View>
      ))}
    </View>
  );
}

// Choix des spécialités d'une UE de Master. Aucune cochée = UE commune à toute l'option.
function SpecialitePicker({ specs, value, onChange }) {
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <View style={{ marginTop: 8, marginBottom: 4 }}>
      <Text style={styles.extraLabel}>Spécialités concernées (aucune cochée = UE commune à toute l’option)</Text>
      {specs.map((sp) => (
        <TouchableOpacity key={sp._id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }} onPress={() => toggle(sp._id)}>
          <Ionicons name={value.includes(sp._id) ? 'checkbox' : 'square-outline'} size={20} color="#00f2fe" />
          <Text style={[styles.extraLabel, { marginLeft: 8, marginBottom: 0 }]}>{sp.nom}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function AcademicStructureScreen({ navigation }) {
  const [path, setPath] = useState([]); // [{ level, id, nom }]
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [editingItem, setEditingItem] = useState(null); // { id, nom, extras: { clé: texte } }
  const [ueChild, setUeChild] = useState('ecus'); // sous une UE : 'ecus' | 'chapitres'
  const [optChild, setOptChild] = useState('niveaux'); // sous une option de Master : 'niveaux' | 'specialites'
  const [specs, setSpecs] = useState([]); // spécialités de l'option courante (Master)
  const [newSpecs, setNewSpecs] = useState([]); // spécialités cochées pour une nouvelle UE
  const [newExtras, setNewExtras] = useState({}); // champs numériques du formulaire d'ajout
  const [showInactive, setShowInactive] = useState(true);
  const [uploadingLogoId, setUploadingLogoId] = useState(null);

  const currentLevelIndex = path.length;
  // Sous une UE (path.length === LEVELS.length) on choisit entre ECU et chapitres.
  const optionEntry = path.length >= 2 ? path[1] : null;
  const isMasterOption = !!(optionEntry && optionEntry.master);
  const inOption = path.length === 2 && isMasterOption; // onglets Niveaux / Spécialités
  const currentLevel = currentLevelIndex < LEVELS.length
    ? (inOption ? OPTION_CHILDREN[optChild] : LEVELS[currentLevelIndex])
    : UE_CHILDREN[ueChild];
  const isLeaf = currentLevelIndex >= LEVELS.length || currentLevel.key === 'specialites';
  const specNames = Object.fromEntries(specs.map((x) => [x._id, x.nom]));
  const parentId = path.length > 0 ? path[path.length - 1].id : undefined;

  const loadItems = useCallback(async () => {
    try {
      setLoading(true);
      const res = await hierarchyService.getLevel(currentLevel.key, parentId);
      setItems(res.items);
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [currentLevel.key, parentId]);

  useEffect(() => { loadItems(); }, [loadItems]);

  // Spécialités de l'option courante (Master) : pour les UE et le résumé des crédits.
  const optionId = isMasterOption ? optionEntry.id : null;
  useEffect(() => {
    if (!optionId) { setSpecs([]); return; }
    hierarchyService.getLevel('specialites', optionId).then((r) => setSpecs((r.items || []).filter((x) => x.actif))).catch(() => setSpecs([]));
  }, [optionId, items]);

  const handleDrillDown = (item) => {
    if (isLeaf) return; // ECU et chapitres : rien en dessous
    setOptChild('niveaux');
    setPath((prev) => [...prev, { level: currentLevel.key, id: item._id, nom: item.nom, master: !!item.master }]);
  };

  const handleBreadcrumbTap = (index) => {
    // index === -1 revient à la racine (Facultés)
    setPath((prev) => prev.slice(0, index + 1));
  };

  const handleAdd = async () => {
    if (!newName.trim()) return;
    try {
      const extra = toNumbers(newExtras, EXTRA_FIELDS[currentLevel.key]);
      if (currentLevel.key === 'matieres' && specs.length) extra.specialites = newSpecs;
      await hierarchyService.createLevelItem(currentLevel.key, newName.trim(), parentId, extra);
      setNewName('');
      setNewExtras({});
      setNewSpecs([]);
      loadItems();
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Création impossible.');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingItem?.nom.trim()) return;
    try {
      const extra = toNumbers(editingItem.extras, EXTRA_FIELDS[currentLevel.key], true);
      if (currentLevel.key === 'matieres' && specs.length) extra.specialites = editingItem.specs || [];
      await hierarchyService.updateLevelItem(currentLevel.key, editingItem.id, editingItem.nom.trim(), extra);
      setEditingItem(null);
      loadItems();
    } catch (error) {
      Alert.alert('Erreur', error.message || 'Modification impossible.');
    }
  };

  const handleToggle = async (item) => {
    try {
      await hierarchyService.toggleLevelItem(currentLevel.key, item._id);
      loadItems();
    } catch (error) {
      Alert.alert('Erreur', error.message);
    }
  };

  const handleDelete = (item) => {
    Alert.alert('Supprimer ?', item.nom, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await hierarchyService.deleteLevelItem(currentLevel.key, item._id);
            loadItems();
          } catch (error) {
            // Le message serveur explique précisément pourquoi (ex: enfants existants)
            Alert.alert('Suppression impossible', error.message);
          }
        },
      },
    ]);
  };

  // 🟢 Logo d'une faculté (Super Admin) : affiché sur l'écran d'entrée de la Bibliothèque.
  const pickAndUploadLogo = async (item) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission refusée', "Autorise l'accès à tes photos dans les réglages du téléphone pour choisir un logo.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });
      if (result.canceled) return;
      setUploadingLogoId(item._id);
      await hierarchyService.uploadFaculteLogo(item._id, result.assets[0]);
      loadItems();
    } catch (error) {
      Alert.alert('Logo non enregistré', error.message || "Impossible d'envoyer le logo.");
    } finally {
      setUploadingLogoId(null);
    }
  };

  const handleLogo = (item) => {
    if (!item.logoUrl) return pickAndUploadLogo(item);
    Alert.alert(`Logo — ${item.nom}`, undefined, [
      { text: 'Changer le logo', onPress: () => pickAndUploadLogo(item) },
      {
        text: 'Retirer le logo',
        style: 'destructive',
        onPress: async () => {
          try {
            await hierarchyService.removeFaculteLogo(item._id);
            loadItems();
          } catch (error) {
            Alert.alert('Erreur', error.message);
          }
        },
      },
      { text: 'Annuler', style: 'cancel' },
    ]);
  };

  const visibleItems = items.filter((i) => showInactive || i.actif);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>Structure académique</Text>
          <Text style={styles.headerSubtitle}>Faculté → Option → Niveau → Semestre → UE → ECU / Chapitre</Text>
        </View>
      </View>

      {/* Fil d'Ariane */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.breadcrumbScroll} contentContainerStyle={styles.breadcrumbRow}>
        <TouchableOpacity onPress={() => handleBreadcrumbTap(-1)}>
          <Text style={[styles.breadcrumbText, path.length === 0 && styles.breadcrumbActive]}>
            {LEVELS[0].labelPlural}
          </Text>
        </TouchableOpacity>
        {path.map((p, idx) => (
          <View key={p.id} style={styles.breadcrumbItem}>
            <Ionicons name="chevron-forward" size={12} color="#475569" style={{ marginHorizontal: 4 }} />
            <TouchableOpacity onPress={() => handleBreadcrumbTap(idx)}>
              <Text style={[styles.breadcrumbText, idx === path.length - 1 && styles.breadcrumbActive]}>
                {p.nom}
              </Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>

      <View style={styles.toolbarRow}>
        <Text style={styles.levelTitle}>{currentLevel.labelPlural} ({visibleItems.length})</Text>
        <TouchableOpacity onPress={() => setShowInactive((v) => !v)} style={styles.filterToggle}>
          <Ionicons name={showInactive ? 'eye-outline' : 'eye-off-outline'} size={14} color="#94a3b8" />
          <Text style={styles.filterToggleText}>{showInactive ? 'Tout afficher' : 'Actifs seulement'}</Text>
        </TouchableOpacity>
      </View>

      {inOption && (
        <View style={styles.tabsRow}>
          {Object.values(OPTION_CHILDREN).map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.tab, optChild === t.key && styles.tabActive]}
              onPress={() => { setOptChild(t.key); setNewExtras({}); setEditingItem(null); }}
            >
              <Text style={[styles.tabText, optChild === t.key && styles.tabTextActive]}>{t.labelPlural}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {currentLevelIndex >= LEVELS.length && (
        <View style={styles.tabsRow}>
          {Object.values(UE_CHILDREN).map((t) => (
            <TouchableOpacity
              key={t.key}
              style={[styles.tab, ueChild === t.key && styles.tabActive]}
              onPress={() => { setUeChild(t.key); setNewExtras({}); setEditingItem(null); }}
            >
              <Text style={[styles.tabText, ueChild === t.key && styles.tabTextActive]}>{t.labelPlural}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {/* Formulaire d'ajout */}
        <View style={styles.addRow}>
          <TextInput
            style={styles.addInput}
            value={newName}
            onChangeText={setNewName}
            placeholder={`Nouvel élément : ${currentLevel.label}...`}
            placeholderTextColor="#64748b"
            onSubmitEditing={handleAdd}
          />
          <TouchableOpacity style={styles.addButton} onPress={handleAdd}>
            <Ionicons name="add" size={20} color="#070b14" />
          </TouchableOpacity>
        </View>
        {/* Crédits d'un nouvel ECU / n° d'un nouveau semestre : à la création (les autres champs se règlent en modifiant) */}
        {currentLevel.key === 'ecus' && (
          <ExtraInputs fields={EXTRA_FIELDS.ecus.slice(0, 1)} values={newExtras} onChange={setNewExtras} />
        )}
        {currentLevel.key === 'semestres' && (
          <ExtraInputs fields={EXTRA_FIELDS.semestres} values={newExtras} onChange={setNewExtras} />
        )}
        {(currentLevel.key === 'niveaux' || currentLevel.key === 'options') && (
          <ExtraInputs fields={EXTRA_FIELDS[currentLevel.key]} values={newExtras} onChange={setNewExtras} />
        )}
        {currentLevel.key === 'matieres' && specs.length > 0 && (
          <SpecialitePicker specs={specs} value={newSpecs} onChange={setNewSpecs} />
        )}

        {loading ? (
          <ActivityIndicator color="#00f2fe" style={{ marginTop: 30 }} />
        ) : visibleItems.length === 0 ? (
          <Text style={styles.emptyText}>
            Rien ici pour l'instant ({currentLevel.labelPlural}).
          </Text>
        ) : (
          visibleItems.map((item) => (
            <View key={item._id} style={styles.itemCard}>
              {editingItem?.id === item._id ? (
                <View>
                  <View style={styles.editRow}>
                    <TextInput
                      style={[styles.addInput, { flex: 1 }]}
                      value={editingItem.nom}
                      onChangeText={(nom) => setEditingItem({ ...editingItem, nom })}
                      autoFocus
                    />
                    <TouchableOpacity onPress={handleSaveEdit} style={styles.iconBtn}>
                      <Ionicons name="checkmark" size={20} color="#34D399" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setEditingItem(null)} style={styles.iconBtn}>
                      <Ionicons name="close" size={20} color="#ff6b6b" />
                    </TouchableOpacity>
                  </View>
                  <ExtraInputs
                    fields={EXTRA_FIELDS[currentLevel.key]}
                    values={editingItem.extras}
                    item={item}
                    onChange={(extras) => setEditingItem({ ...editingItem, extras })}
                  />
                  {currentLevel.key === 'matieres' && specs.length > 0 && (
                    <SpecialitePicker specs={specs} value={editingItem.specs || []} onChange={(v) => setEditingItem({ ...editingItem, specs: v })} />
                  )}
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.itemRow}
                  onPress={() => handleDrillDown(item)}
                  activeOpacity={!isLeaf ? 0.7 : 1}
                >
                  {currentLevel.key === 'facultes' ? (
                    <View style={styles.logoThumb}>
                      {item.logoUrl ? (
                        <Image source={{ uri: item.logoUrl }} style={styles.logoThumbImg} resizeMode="contain" />
                      ) : (
                        <Ionicons name="image-outline" size={18} color="#475569" />
                      )}
                    </View>
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemName, !item.actif && styles.itemNameInactive]}>{item.nom}</Text>
                    {(() => {
                      const s = summaryOf(currentLevel.key, item, specNames);
                      return s ? <Text style={[styles.summaryText, s.warn && styles.summaryWarn]}>{s.text}</Text> : null;
                    })()}
                    {!item.actif && <Text style={styles.inactiveBadge}>Désactivé</Text>}
                  </View>
                  <View style={styles.itemActions}>
                    {currentLevel.key === 'facultes' ? (
                      <TouchableOpacity onPress={() => handleLogo(item)} style={styles.iconBtn} disabled={uploadingLogoId === item._id}>
                        {uploadingLogoId === item._id
                          ? <ActivityIndicator size="small" color="#00f2fe" />
                          : <Ionicons name="image-outline" size={16} color="#00f2fe" />}
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => setEditingItem({
                        id: item._id,
                        nom: item.nom,
                        extras: Object.fromEntries((EXTRA_FIELDS[currentLevel.key] || []).map((f) => [f.key, item[f.key] ?? ''])),
                        specs: item.specialites || [],
                      })}
                      style={styles.iconBtn}
                    >
                      <Ionicons name="pencil-outline" size={16} color="#94a3b8" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleToggle(item)} style={styles.iconBtn}>
                      <Ionicons name={item.actif ? 'eye-off-outline' : 'eye-outline'} size={16} color="#94a3b8" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleDelete(item)} style={styles.iconBtn}>
                      <Ionicons name="trash-outline" size={16} color="#ff6b6b" />
                    </TouchableOpacity>
                    {!isLeaf && (
                      <Ionicons name="chevron-forward" size={16} color="#475569" />
                    )}
                  </View>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#070b14' },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: '#1e293b',
  },
  backButton: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: '#10172a',
    justifyContent: 'center', alignItems: 'center', marginRight: 12,
  },
  headerTitle: { color: '#00f2fe', fontSize: 16, fontWeight: 'bold' },
  headerSubtitle: { color: '#64748b', fontSize: 10, marginTop: 2 },

  breadcrumbScroll: { maxHeight: 40, borderBottomWidth: 1, borderBottomColor: '#1e293b' },
  breadcrumbRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  breadcrumbItem: { flexDirection: 'row', alignItems: 'center' },
  breadcrumbText: { color: '#64748b', fontSize: 12, fontWeight: '600' },
  breadcrumbActive: { color: '#00f2fe' },

  toolbarRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 12,
  },
  levelTitle: { color: '#fff', fontSize: 15, fontWeight: 'bold' },
  filterToggle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  filterToggleText: { color: '#94a3b8', fontSize: 11 },

  body: { padding: 16, paddingBottom: 60 },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  addInput: {
    flex: 1, backgroundColor: '#10172a', borderRadius: 10, borderWidth: 1, borderColor: '#1e293b',
    paddingHorizontal: 12, paddingVertical: 10, color: '#fff', fontSize: 13,
  },
  addButton: {
    width: 42, height: 42, borderRadius: 10, backgroundColor: '#00f2fe',
    justifyContent: 'center', alignItems: 'center',
  },
  emptyText: { color: '#64748b', fontSize: 12, textAlign: 'center', marginTop: 30 },

  itemCard: {
    backgroundColor: '#10172a', borderRadius: 12, borderWidth: 1, borderColor: '#1e293b',
    marginBottom: 8, paddingHorizontal: 14, paddingVertical: 12,
  },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  itemName: { color: '#fff', fontSize: 14, fontWeight: '600' },
  itemNameInactive: { color: '#64748b', textDecorationLine: 'line-through' },
  inactiveBadge: { color: '#ff6b6b', fontSize: 10, marginTop: 2 },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: { padding: 4 },
  logoThumb: {
    width: 40, height: 40, borderRadius: 10, backgroundColor: '#FFFFFF', marginRight: 12,
    justifyContent: 'center', alignItems: 'center', overflow: 'hidden',
  },
  logoThumbImg: { width: 34, height: 34 },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  extraLabel: { color: '#94a3b8', fontSize: 11, marginBottom: 4 },
  summaryText: { color: '#94a3b8', fontSize: 11, marginTop: 2 },
  summaryWarn: { color: '#fbbf24' },
  tabsRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  tab: { borderWidth: 1, borderColor: '#1e293b', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 6 },
  tabActive: { backgroundColor: '#00f2fe', borderColor: '#00f2fe' },
  tabText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  tabTextActive: { color: '#070b14', fontWeight: 'bold' },
});
