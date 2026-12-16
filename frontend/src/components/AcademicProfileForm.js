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

<<<<<<< HEAD
export default function AcademicProfileForm({ initial, submitLabel = 'Enregistrer', onSubmit, colors }) {
=======
export default function AcademicProfileForm({ initial, submitLabel = 'Enregistrer', onSubmit, colors, loadLevel }) {
  // `loadLevel` : source des listes. Par défaut l'API connectée ; l'inscription passe la version publique.
  const load = loadLevel || hierarchyService.getLevel;
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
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
<<<<<<< HEAD
        const res = await hierarchyService.getLevel('facultes');
=======
        const res = await load('facultes');
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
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
<<<<<<< HEAD
        const res = await hierarchyService.getLevel('options', faculteId);
=======
        const res = await load('options', faculteId);
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
        setOptions(res.items || []);
      } catch (e) {
        setOptions([]);
      } finally {
        setLoadingOptions(false);
      }
    })();
  }, [faculteId]);

<<<<<<< HEAD
  const selectedOption = options.find((o) => o._id === optionId);
=======
  // Cycle : Licence ou Master (le Master recommence au semestre 1). Déduit de l'option si on corrige un parcours.
  const [cycle, setCycle] = useState(null);
  const selectedOption = options.find((o) => o._id === optionId);
  useEffect(() => {
    if (cycle === null && selectedOption) setCycle(selectedOption.master ? 'master' : 'licence');
  }, [selectedOption, cycle]);
  const optionsOfCycle = cycle ? options.filter((o) => (cycle === 'master') === !!o.master) : [];
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
  const isMaster = !!(selectedOption && selectedOption.master);
  const semestresList = isMaster ? SEMESTRES_MASTER : SEMESTRES_LICENCE;
  useEffect(() => { if (semestre && !semestresList.includes(semestre)) setSemestre(null); }, [isMaster]); // eslint-disable-line

  // 🟢 Master : une option peut avoir plusieurs spécialités → l'étudiant en choisit une.
  const [specialites, setSpecialites] = useState([]);
  const [specialiteId, setSpecialiteId] = useState(initial?.specialite || null);
  useEffect(() => {
    if (!optionId || !isMaster) { setSpecialites([]); return; }
    let alive = true;
<<<<<<< HEAD
    hierarchyService.getLevel('specialites', optionId)
=======
    load('specialites', optionId)
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
      .then((res) => { if (alive) setSpecialites((res.items || []).filter((x) => x.actif !== false)); })
      .catch(() => { if (alive) setSpecialites([]); });
    return () => { alive = false; };
  }, [optionId, isMaster]);
  const chooseOption = (id) => { if (id !== optionId) { setOptionId(id); setSpecialiteId(null); } };
<<<<<<< HEAD
  const stepSemestre = specialites.length ? 4 : 3;
=======
  const chooseCycle = (value) => {
    if (value === cycle) return;
    setCycle(value);
    setOptionId(null);
    setSpecialiteId(null);
    setSemestre(null);
  };
  const stepSemestre = specialites.length ? 5 : 4;
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)

  const chooseFaculte = (id) => {
    if (id === faculteId) return;
    setFaculteId(id);
    setOptionId(null); // l'option dépend de la faculté
    setSpecialiteId(null);
<<<<<<< HEAD
=======
    setSemestre(null);
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
  };

  const submit = async () => {
    if (!faculteId || !optionId || !semestre) {
<<<<<<< HEAD
      setError('Choisis ta faculté, ton option et ton semestre actuel.');
=======
      setError('Choisis ta faculté, ton cycle, ton option et ton semestre actuel.');
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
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
      {facultes.length === 0 ? <Text style={s.muted}>Aucune faculté disponible pour l'instant.</Text> : null}
      {facultes.map((f) => <Row key={f._id} label={f.nom} selected={faculteId === f._id} onPress={() => chooseFaculte(f._id)} />)}

<<<<<<< HEAD
      <Text style={s.label}>2. Ton option</Text>
      {!faculteId ? (
        <Text style={s.muted}>Choisis d'abord ta faculté.</Text>
      ) : loadingOptions ? (
        <ActivityIndicator color={c.accent} style={{ marginVertical: 12 }} />
      ) : options.length === 0 ? (
        <Text style={s.muted}>Aucune option dans cette faculté pour l'instant.</Text>
      ) : (
        options.map((o) => (
=======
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
      ) : optionsOfCycle.length === 0 ? (
        <Text style={s.muted}>{cycle === 'master' ? 'Aucune option de Master dans cette faculté pour l\'instant.' : 'Aucune option de Licence dans cette faculté pour l\'instant.'}</Text>
      ) : (
        optionsOfCycle.map((o) => (
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
          <Row key={o._id} label={o.troncCommun ? `${o.nom} (Licence 1)` : o.master ? `${o.nom} (Master)` : o.nom} selected={optionId === o._id} onPress={() => chooseOption(o._id)} />
        ))
      )}

      {specialites.length > 0 ? (
        <>
<<<<<<< HEAD
          <Text style={s.label}>3. Ta spécialité</Text>
=======
          <Text style={s.label}>4. Ta spécialité</Text>
>>>>>>> 87f6111 (v35 : bulletin en page principale, Master, spécialités)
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
  submit: { backgroundColor: c.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 22 },
  submitText: { color: c.onAccent, fontSize: 14, fontWeight: 'bold' },
});
