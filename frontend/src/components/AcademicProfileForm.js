import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import hierarchyService from '../services/hierarchyService';
import { useTheme } from '../context/ThemeContext';

// Choix du parcours : faculté → option → semestre actuel.
// Utilisé par l'étudiant (premier choix) et par un admin qui corrige un parcours.
// `colors` (facultatif) force une palette (le panneau admin est toujours sombre).
const SEMESTRES_LICENCE = [1, 2, 3, 4, 5, 6];
const SEMESTRES_MASTER = [1, 2, 3, 4]; // Master = autre cycle : on recommence au semestre 1
const NIVEAU_DE = { 1: 'Licence 1', 2: 'Licence 1', 3: 'Licence 2', 4: 'Licence 2', 5: 'Licence 3', 6: 'Licence 3' };
const NIVEAU_MASTER = { 1: 'Master 1', 2: 'Master 1', 3: 'Master 2', 4: 'Master 2' };

export default function AcademicProfileForm({ initial, submitLabel = 'Enregistrer', onSubmit, colors, loadLevel }) {
  // `loadLevel` : source des listes. Par défaut l'API connectée ; l'inscription passe la version publique.
  const load = loadLevel || hierarchyService.getLevel;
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
  const [optionsError, setOptionsError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [loadError, setLoadError] = useState('');
  const loadFacultes = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await load('facultes');
      setFacultes(res.items || []);
    } catch (e) {
      setLoadError(e.message || 'Impossible de charger les facultés. Vérifie ta connexion (le serveur peut mettre une minute à se réveiller).');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { loadFacultes(); }, []);

  useEffect(() => {
    if (!faculteId) { setOptions([]); return; }
    (async () => {
      setLoadingOptions(true);
      try {
        const res = await load('options', faculteId);
        // Le « Tronc commun » n'est pas un choix : il s'ouvre automatiquement à tout étudiant de Licence de la faculté.
        setOptions((res.items || []).filter((o) => !o.troncCommun));
        setOptionsError('');
      } catch (e) {
        setOptions([]);
        setOptionsError(e.message || 'Impossible de charger les options.');
      } finally {
        setLoadingOptions(false);
      }
    })();
  }, [faculteId]);

  // Cycle : Licence ou Master (le Master recommence au semestre 1). Déduit de l'option si on corrige un parcours.
  const [cycle, setCycle] = useState(null);
  const selectedOption = options.find((o) => o._id === optionId);
  useEffect(() => {
    if (cycle === null && selectedOption) setCycle(selectedOption.master ? 'master' : 'licence');
  }, [selectedOption, cycle]);
  const optionsOfCycle = cycle ? options.filter((o) => (cycle === 'master') === !!o.master) : [];
  const isMaster = !!(selectedOption && selectedOption.master);
  const semestresList = isMaster ? SEMESTRES_MASTER : SEMESTRES_LICENCE;
  useEffect(() => { if (semestre && !semestresList.includes(semestre)) setSemestre(null); }, [isMaster]); // eslint-disable-line

  // 🟢 Master : une option peut avoir plusieurs spécialités → l'étudiant en choisit une.
  const [specialites, setSpecialites] = useState([]);
  const [specialiteId, setSpecialiteId] = useState(initial?.specialite || null);
  useEffect(() => {
    if (!optionId || !isMaster) { setSpecialites([]); return; }
    let alive = true;
    load('specialites', optionId)
      .then((res) => { if (alive) setSpecialites((res.items || []).filter((x) => x.actif !== false)); })
      .catch(() => { if (alive) setSpecialites([]); });
    return () => { alive = false; };
  }, [optionId, isMaster]);
  const chooseOption = (id) => { if (id !== optionId) { setOptionId(id); setSpecialiteId(null); } };
  const chooseCycle = (value) => {
    if (value === cycle) return;
    setCycle(value);
    setOptionId(null);
    setSpecialiteId(null);
    setSemestre(null);
  };
  const stepSemestre = specialites.length ? 5 : 4;

  const chooseFaculte = (id) => {
    if (id === faculteId) return;
    setFaculteId(id);
    setOptionId(null); // l'option dépend de la faculté
    setSpecialiteId(null);
    setSemestre(null);
  };

  const submit = async () => {
    if (!faculteId || !optionId || !semestre) {
      setError('Choisis ta faculté, ton cycle, ton option et ton semestre actuel.');
      return;
    }
    if (specialites.length && !specialiteId) {
      setError('Choisis ta spécialité.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onSubmit({ faculte: faculteId, option: optionId, semestre, ...(specialites.length ? { specialite: specialiteId } : {}) });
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
      {loadError ? (
        <View>
          <Text style={s.error}>{loadError}</Text>
          <TouchableOpacity style={s.retry} onPress={loadFacultes}><Text style={s.retryText}>Réessayer</Text></TouchableOpacity>
        </View>
      ) : facultes.length === 0 ? <Text style={s.muted}>Aucune faculté disponible pour l'instant.</Text> : null}
      {facultes.map((f) => <Row key={f._id} label={f.nom} selected={faculteId === f._id} onPress={() => chooseFaculte(f._id)} />)}

      <Text style={s.label}>2. Ton cycle</Text>
      {!faculteId ? (
        <Text style={s.muted}>Choisis d'abord ta faculté.</Text>
      ) : (
        <View style={s.chips}>
          {[['licence', 'Licence'], ['master', 'Master']].map(([key, label]) => (
            <TouchableOpacity key={key} style={[s.chip, cycle === key && s.chipOn]} onPress={() => chooseCycle(key)}>
              <Text style={[s.chipText, cycle === key && s.chipTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Text style={s.label}>3. Ton option</Text>
      {!faculteId || !cycle ? (
        <Text style={s.muted}>Choisis d'abord ta faculté et ton cycle.</Text>
      ) : loadingOptions ? (
        <ActivityIndicator color={c.accent} style={{ marginVertical: 12 }} />
      ) : optionsError ? (
        <Text style={s.error}>{optionsError}</Text>
      ) : optionsOfCycle.length === 0 ? (
        <Text style={s.muted}>{cycle === 'master' ? 'Aucune option de Master dans cette faculté pour l\'instant.' : 'Aucune option de Licence dans cette faculté pour l\'instant.'}</Text>
      ) : (
        optionsOfCycle.map((o) => (
          <Row key={o._id} label={o.master ? `${o.nom} (Master)` : o.nom} selected={optionId === o._id} onPress={() => chooseOption(o._id)} />
        ))
      )}

      {specialites.length > 0 ? (
        <>
          <Text style={s.label}>4. Ta spécialité</Text>
          {specialites.map((sp) => <Row key={sp._id} label={sp.nom} selected={specialiteId === sp._id} onPress={() => setSpecialiteId(sp._id)} />)}
        </>
      ) : null}

      <Text style={s.label}>{stepSemestre}. Ton semestre actuel</Text>
      <View style={s.chips}>
        {semestresList.map((n) => (
          <TouchableOpacity key={n} style={[s.chip, semestre === n && s.chipOn]} onPress={() => setSemestre(n)}>
            <Text style={[s.chipText, semestre === n && s.chipTextOn]}>S{n}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {semestre ? <Text style={s.muted}>{(isMaster ? NIVEAU_MASTER : NIVEAU_DE)[semestre]} · tu verras aussi les semestres précédents et le suivant.</Text> : null}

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
  retry: { alignSelf: 'flex-start', borderWidth: 1, borderColor: c.accent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginTop: 8 },
  retryText: { color: c.accent, fontSize: 13, fontWeight: '700' },
  submit: { backgroundColor: c.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 22 },
  submitText: { color: c.onAccent, fontSize: 14, fontWeight: 'bold' },
});
