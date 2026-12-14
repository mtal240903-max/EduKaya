import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import hierarchyService from '../services/hierarchyService';
import { useTheme } from '../context/ThemeContext';

// Choix du parcours : faculté → option → semestre actuel.
// Utilisé par l'étudiant (premier choix) et par un admin qui corrige un parcours.
// `colors` (facultatif) force une palette (le panneau admin est toujours sombre).
const SEMESTRES = [1, 2, 3, 4, 5, 6];
const NIVEAU_DE = { 1: 'Licence 1', 2: 'Licence 1', 3: 'Licence 2', 4: 'Licence 2', 5: 'Licence 3', 6: 'Licence 3' };

export default function AcademicProfileForm({ initial, submitLabel = 'Enregistrer', onSubmit, colors }) {
  const { theme } = useTheme();
  const c = colors || {
    text: theme.textPrimary, muted: theme.textMuted, border: theme.border,
    surface: theme.surfaceAlt, accent: theme.accent, onAccent: theme.mode === 'dark' ? '#070b14' : '#FFFFFF',
  };
  const s = getStyles(c);

  const [facultes, setFacultes] = useState([]);
  const [options, setOptions] = useState([]);
  const [faculteId, setFaculteId] = useState(initial?.faculte || null);
  const [optionId, setOptionId] = useState(initial?.option || null);
  const [semestre, setSemestre] = useState(initial?.semestreActuel || null);
  const [loading, setLoading] = useState(true);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await hierarchyService.getLevel('facultes');
        setFacultes(res.items || []);
      } catch (e) {
        setError(e.message || 'Impossible de charger les facultés.');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!faculteId) { setOptions([]); return; }
    (async () => {
      setLoadingOptions(true);
      try {
        const res = await hierarchyService.getLevel('options', faculteId);
        setOptions(res.items || []);
      } catch (e) {
        setOptions([]);
      } finally {
        setLoadingOptions(false);
      }
    })();
  }, [faculteId]);

  const chooseFaculte = (id) => {
    if (id === faculteId) return;
    setFaculteId(id);
    setOptionId(null); // l'option dépend de la faculté
  };

  const submit = async () => {
    if (!faculteId || !optionId || !semestre) {
      setError('Choisis ta faculté, ton option et ton semestre actuel.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ faculte: faculteId, option: optionId, semestre });
    } catch (e) {
      setError(e.message || 'Enregistrement impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <ActivityIndicator color={c.accent} style={{ marginVertical: 24 }} />;

  const Row = ({ label, selected, onPress }) => (
    <TouchableOpacity style={[s.row, selected && s.rowOn]} onPress={onPress} activeOpacity={0.8}>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={18} color={selected ? c.accent : c.muted} />
      <Text style={[s.rowText, selected && s.rowTextOn]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View>
      <Text style={s.label}>1. Ta faculté</Text>
      {facultes.length === 0 ? <Text style={s.muted}>Aucune faculté disponible pour l'instant.</Text> : null}
      {facultes.map((f) => <Row key={f._id} label={f.nom} selected={faculteId === f._id} onPress={() => chooseFaculte(f._id)} />)}

      <Text style={s.label}>2. Ton option</Text>
      {!faculteId ? (
        <Text style={s.muted}>Choisis d'abord ta faculté.</Text>
      ) : loadingOptions ? (
        <ActivityIndicator color={c.accent} style={{ marginVertical: 12 }} />
      ) : options.length === 0 ? (
        <Text style={s.muted}>Aucune option dans cette faculté pour l'instant.</Text>
      ) : (
        options.map((o) => (
          <Row key={o._id} label={o.troncCommun ? `${o.nom} (Licence 1)` : o.nom} selected={optionId === o._id} onPress={() => setOptionId(o._id)} />
        ))
      )}

      <Text style={s.label}>3. Ton semestre actuel</Text>
      <View style={s.chips}>
        {SEMESTRES.map((n) => (
          <TouchableOpacity key={n} style={[s.chip, semestre === n && s.chipOn]} onPress={() => setSemestre(n)}>
            <Text style={[s.chipText, semestre === n && s.chipTextOn]}>S{n}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {semestre ? <Text style={s.muted}>{NIVEAU_DE[semestre]} · tu verras aussi les semestres précédents et le suivant.</Text> : null}

      {error ? <Text style={s.error}>{error}</Text> : null}

      <TouchableOpacity style={s.submit} onPress={submit} disabled={submitting}>
        {submitting ? <ActivityIndicator color={c.onAccent} /> : <Text style={s.submitText}>{submitLabel}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const getStyles = (c) => StyleSheet.create({
  label: { color: c.text, fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  muted: { color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  row: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: 12,
    borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 8,
  },
  rowOn: { borderColor: c.accent },
  rowText: { color: c.text, fontSize: 14, marginLeft: 10, flex: 1 },
  rowTextOn: { fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { color: c.text, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: c.onAccent, fontWeight: 'bold' },
  error: { color: '#ef4444', fontSize: 12, marginTop: 14 },
  submit: { backgroundColor: c.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 22 },
  submitText: { color: c.onAccent, fontSize: 14, fontWeight: 'bold' },
});
