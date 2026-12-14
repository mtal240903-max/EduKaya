import React, { useState, useEffect, useCallback } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import hierarchyService from '../../../services/hierarchyService';

// Choix des « zones de travail » d'un administrateur, par le Super Admin.
// On descend dans la structure (Faculté → Option → Niveau → Semestre → UE)
// et on autorise le niveau voulu : une zone couvre tout ce qui est en dessous.
// `zones` = [{ level, ref, label }] ; `onChange` reçoit la nouvelle liste.
const LEVELS = ['facultes', 'options', 'niveaux', 'semestres', 'matieres'];
const LEVEL_LABELS = { facultes: 'Faculté', options: 'Option', niveaux: 'Niveau', semestres: 'Semestre', matieres: 'UE' };

export default function ZonePicker({ zones, onChange }) {
  const [path, setPath] = useState([]); // [{ level, id, nom }]
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const levelIndex = path.length; // niveau affiché = LEVELS[levelIndex]
  const level = LEVELS[levelIndex];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const parent = path[path.length - 1];
      const res = await hierarchyService.getLevel(level, parent?.id);
      setItems(res.items || []);
    } catch (e) {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [level, path]);

  useEffect(() => { if (level) load(); }, [level, load]);

  const isAllowed = (lvl, id) => zones.some((z) => z.level === lvl && String(z.ref) === String(id));
  const labelFor = (item) => [...path.map((p) => p.nom), item.nom].join(' > ');

  const toggle = (item) => {
    if (isAllowed(level, item._id)) {
      onChange(zones.filter((z) => !(z.level === level && String(z.ref) === String(item._id))));
    } else {
      onChange([...zones, { level, ref: item._id, label: labelFor(item) }]);
    }
  };

  const drillDown = (item) => {
    if (levelIndex >= LEVELS.length - 1) return;
    setPath([...path, { level, id: item._id, nom: item.nom }]);
  };

  const removeZone = (zone) =>
    onChange(zones.filter((z) => !(z.level === zone.level && String(z.ref) === String(zone.ref))));

  return (
    <View>
      <Text style={s.title}>Zones autorisées ({zones.length})</Text>
      {zones.length === 0 ? (
        <Text style={s.warn}>Aucune zone : cet administrateur ne pourra rien modifier tant qu'une zone n'est pas choisie.</Text>
      ) : (
        <View style={s.chips}>
          {zones.map((z) => (
            <TouchableOpacity key={`${z.level}:${z.ref}`} style={s.zoneChip} onPress={() => removeZone(z)}>
              <Text style={s.zoneChipText} numberOfLines={1}>{LEVEL_LABELS[z.level]} · {z.label}</Text>
              <Ionicons name="close" size={12} color="#00f2fe" style={{ marginLeft: 6 }} />
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={s.help}>
        Descends dans la structure puis appuie sur « Autoriser » : une faculté autorisée couvre toutes ses options, niveaux, semestres, UE et ECU.
      </Text>

      <View style={s.crumbRow}>
        <TouchableOpacity onPress={() => setPath([])}>
          <Text style={s.crumb}>Facultés</Text>
        </TouchableOpacity>
        {path.map((p, i) => (
          <React.Fragment key={p.id}>
            <Text style={s.crumbSep}> › </Text>
            <TouchableOpacity onPress={() => setPath(path.slice(0, i + 1))}>
              <Text style={s.crumb}>{p.nom}</Text>
            </TouchableOpacity>
          </React.Fragment>
        ))}
      </View>
      {path.length > 0 && (
        <TouchableOpacity style={s.back} onPress={() => setPath(path.slice(0, -1))}>
          <Ionicons name="arrow-back" size={14} color="#94a3b8" />
          <Text style={s.backText}>Retour</Text>
        </TouchableOpacity>
      )}

      <View style={s.box}>
        {loading ? (
          <ActivityIndicator color="#00f2fe" style={{ padding: 14 }} />
        ) : items.length === 0 ? (
          <Text style={s.empty}>Aucun élément à ce niveau.</Text>
        ) : (
          items.map((item) => {
            const allowed = isAllowed(level, item._id);
            const canDrill = levelIndex < LEVELS.length - 1;
            return (
              <View key={item._id} style={s.row}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => (canDrill ? drillDown(item) : toggle(item))}>
                  <Text style={s.rowText} numberOfLines={2}>
                    {item.nom}{item.actif === false ? '  (désactivé)' : ''}
                  </Text>
                  {canDrill && <Text style={s.rowSub}>Ouvrir ›</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={[s.allowBtn, allowed && s.allowBtnOn]} onPress={() => toggle(item)}>
                  <Ionicons name={allowed ? 'checkmark' : 'add'} size={13} color={allowed ? '#070b14' : '#00f2fe'} />
                  <Text style={[s.allowText, allowed && s.allowTextOn]}>{allowed ? 'Autorisé' : 'Autoriser'}</Text>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  title: { color: '#cbd5e1', fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  warn: { color: '#fbbf24', fontSize: 11, lineHeight: 15, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  zoneChip: {
    flexDirection: 'row', alignItems: 'center', maxWidth: '100%',
    backgroundColor: 'rgba(0, 242, 254, 0.12)', borderColor: '#00f2fe', borderWidth: 1,
    borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5,
  },
  zoneChipText: { color: '#00f2fe', fontSize: 11, fontWeight: '600', flexShrink: 1 },
  help: { color: '#64748b', fontSize: 11, lineHeight: 15, marginBottom: 8 },
  crumbRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 },
  crumb: { color: '#00f2fe', fontSize: 12, fontWeight: '600' },
  crumbSep: { color: '#64748b', fontSize: 12 },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  backText: { color: '#94a3b8', fontSize: 11, marginLeft: 4 },
  box: { backgroundColor: '#0b1120', borderRadius: 10, borderWidth: 1, borderColor: '#1e293b', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#1e293b' },
  rowText: { color: '#e2e8f0', fontSize: 13 },
  rowSub: { color: '#64748b', fontSize: 10, marginTop: 2 },
  empty: { color: '#64748b', fontSize: 11, padding: 14, textAlign: 'center' },
  allowBtn: {
    flexDirection: 'row', alignItems: 'center', marginLeft: 10,
    borderWidth: 1, borderColor: '#00f2fe', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5,
  },
  allowBtnOn: { backgroundColor: '#00f2fe' },
  allowText: { color: '#00f2fe', fontSize: 11, fontWeight: '700', marginLeft: 3 },
  allowTextOn: { color: '#070b14' },
});
