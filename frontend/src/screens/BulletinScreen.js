import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, SafeAreaView, ScrollView, ActivityIndicator,
  Alert, KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import AppHeader from '../components/AppHeader';
import bulletinService from '../services/bulletinService';
import { computeBulletin } from '../utils/bulletinCalc';

// Mon bulletin : l'étudiant saisit ses notes TD et Devoir par ECU ; l'app calcule les moyennes,
// la validation par UE (seuil de la faculté), les crédits et la mention. Les notes sont privées
// et enregistrées automatiquement ; le PDF reprend la mise en page de la table de spéciation.
const toNum = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isNaN(n) ? null : n;
};
const fmt = (n) => (n === null || n === undefined ? '—' : String(Math.round(n * 100) / 100).replace('.', ','));
const invalidNote = (v) => { const n = toNum(v); return v !== '' && v !== undefined && (n === null || n < 0 || n > 20); };

export default function BulletinScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = useMemo(() => getStyles(theme), [theme]);

  const [semestres, setSemestres] = useState([]);
  const [semestreId, setSemestreId] = useState(null);
  const [data, setData] = useState(null);      // { ues, seuil, semestre }
  const [notes, setNotes] = useState({});      // { cle: { td, devoir, poidsTD, poidsDevoir } } (textes)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [saveMsg, setSaveMsg] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);
  const [openPoids, setOpenPoids] = useState({});
  const timer = useRef(null);
  const loadedFor = useRef(null); // évite d'enregistrer juste après le chargement

  // 1. Liste des semestres du parcours
  useEffect(() => {
    (async () => {
      try {
        const res = await bulletinService.listSemestres();
        setSemestres(res.semestres || []);
        const first = (res.semestres || []).find((s) => s.courant) || (res.semestres || [])[0];
        if (first) setSemestreId(first._id); else setLoading(false);
      } catch (e) {
        setError(e.message);
        setLoading(false);
      }
    })();
  }, []);

  // 2. Tableau + notes du semestre choisi
  const loadSemestre = useCallback(async (id) => {
    setLoading(true); setError(''); setSaveState('idle');
    try {
      const res = await bulletinService.get(id);
      const initial = {};
      Object.values(res.notes || {}).forEach((n) => {
        initial[n.cle] = {
          td: n.td === null || n.td === undefined ? '' : String(n.td).replace('.', ','),
          devoir: n.devoir === null || n.devoir === undefined ? '' : String(n.devoir).replace('.', ','),
          poidsTD: n.poidsTD ?? null,
          poidsDevoir: n.poidsDevoir ?? null,
        };
      });
      loadedFor.current = id;
      setData({ ues: res.ues, seuil: res.seuil, semestre: res.semestre });
      setNotes(initial);
    } catch (e) {
      setError(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (semestreId) loadSemestre(semestreId); }, [semestreId, loadSemestre]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // 3. Calcul en direct (même fonction que le serveur) avec les notes valides
  const calc = useMemo(() => {
    if (!data) return null;
    const numeric = {};
    Object.entries(notes).forEach(([cle, n]) => {
      const td = invalidNote(n.td) ? null : toNum(n.td);
      const devoir = invalidNote(n.devoir) ? null : toNum(n.devoir);
      numeric[cle] = { td, devoir, poidsTD: n.poidsTD, poidsDevoir: n.poidsDevoir };
    });
    return computeBulletin(data.ues, numeric, data.seuil);
  }, [data, notes]);

  const hasInvalid = Object.values(notes).some((n) => invalidNote(n.td) || invalidNote(n.devoir));

  // 4. Enregistrement automatique (après une courte pause de saisie)
  const scheduleSave = (nextNotes) => {
    clearTimeout(timer.current);
    if (Object.values(nextNotes).some((n) => invalidNote(n.td) || invalidNote(n.devoir))) {
      setSaveState('error'); setSaveMsg('Une note doit être comprise entre 0 et 20 — pas encore enregistrée.');
      return;
    }
    setSaveState('saving'); setSaveMsg('');
    const idAtStart = semestreId;
    timer.current = setTimeout(async () => {
      try {
        const payload = Object.entries(nextNotes).map(([cle, n]) => ({
          cle, td: n.td, devoir: n.devoir, poidsTD: n.poidsTD ?? undefined, poidsDevoir: n.poidsDevoir ?? undefined,
        }));
        await bulletinService.save(idAtStart, payload);
        if (loadedFor.current === idAtStart) { setSaveState('saved'); setSaveMsg(''); }
      } catch (e) {
        setSaveState('error'); setSaveMsg(e.message);
      }
    }, 900);
  };

  const update = (cle, patch) => {
    setNotes((prev) => {
      const next = { ...prev, [cle]: { td: '', devoir: '', poidsTD: null, poidsDevoir: null, ...(prev[cle] || {}), ...patch } };
      scheduleSave(next);
      return next;
    });
  };

  const setPoidsTD = (cle, text) => {
    const n = toNum(text);
    if (text === '' || n === null) return update(cle, { poidsTD: null, poidsDevoir: null });
    const td = Math.max(0, Math.min(100, n));
    update(cle, { poidsTD: td, poidsDevoir: 100 - td });
  };

  const handlePdf = async () => {
    if (hasInvalid) { Alert.alert('Notes à corriger', 'Une note doit être comprise entre 0 et 20.'); return; }
    setPdfBusy(true);
    try {
      clearTimeout(timer.current);
      // On enregistre d'abord pour que le PDF contienne les dernières notes saisies.
      const payload = Object.entries(notes).map(([cle, n]) => ({ cle, td: n.td, devoir: n.devoir, poidsTD: n.poidsTD ?? undefined, poidsDevoir: n.poidsDevoir ?? undefined }));
      await bulletinService.save(semestreId, payload);
      setSaveState('saved');
      await bulletinService.downloadPdf(semestreId, `bulletin-${data?.semestre?.numero ? 'S' + data.semestre.numero : 'semestre'}`);
    } catch (e) {
      Alert.alert('PDF', e.message || 'Impossible de générer le PDF.');
    } finally {
      setPdfBusy(false);
    }
  };

  const badge = (ue) => {
    if (ue.moyenne === null) return { text: 'En cours', color: theme.textMuted };
    return ue.valide ? { text: 'Validée', color: '#16a34a' } : { text: 'Non validée', color: '#ef4444' };
  };

  const renderEcu = (item, ueIdx, itIdx) => {
    const n = notes[item.cle] || { td: '', devoir: '' };
    const res = calc?.ues[ueIdx]?.items[itIdx];
    const isUe = item.cle.startsWith('ue:');
    const poidsOpen = !!openPoids[item.cle];
    return (
      <View key={item.cle} style={styles.ecuRow}>
        <View style={styles.ecuTop}>
          <Text style={styles.ecuName} numberOfLines={2}>{isUe ? 'Note de l’UE' : item.nom}</Text>
          <Text style={styles.ecuCredits}>{item.credits} cr.</Text>
        </View>
        <View style={styles.inputsRow}>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Note TD</Text>
            <TextInput
              style={[styles.input, invalidNote(n.td) && styles.inputBad]}
              value={n.td} onChangeText={(t) => update(item.cle, { td: t })}
              keyboardType="decimal-pad" placeholder="/20" placeholderTextColor={theme.textMuted} maxLength={5}
            />
          </View>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Note Devoir</Text>
            <TextInput
              style={[styles.input, invalidNote(n.devoir) && styles.inputBad]}
              value={n.devoir} onChangeText={(t) => update(item.cle, { devoir: t })}
              keyboardType="decimal-pad" placeholder="/20" placeholderTextColor={theme.textMuted} maxLength={5}
            />
          </View>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Moyenne</Text>
            <Text style={styles.moyenne}>{fmt(res?.moyenne)}</Text>
          </View>
        </View>
        <TouchableOpacity onPress={() => setOpenPoids((p) => ({ ...p, [item.cle]: !p[item.cle] }))}>
          <Text style={styles.poidsLink}>
            Pondération : TD {res?.poidsTD ?? item.poidsTD} % · Devoir {res?.poidsDevoir ?? item.poidsDevoir} %  {poidsOpen ? '▲' : '▼ modifier'}
          </Text>
        </TouchableOpacity>
        {poidsOpen && (
          <View style={styles.poidsEdit}>
            <Text style={styles.inputLabel}>% TD (le Devoir complète à 100 %)</Text>
            <TextInput
              style={[styles.input, { width: 90 }]}
              value={n.poidsTD === null || n.poidsTD === undefined ? '' : String(n.poidsTD)}
              onChangeText={(t) => setPoidsTD(item.cle, t)}
              keyboardType="number-pad" placeholder={String(item.poidsTD)} placeholderTextColor={theme.textMuted} maxLength={3}
            />
            <Text style={styles.poidsHint}>Vide = pondération par défaut de l’ECU. Selon ton enseignant, elle peut différer.</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <AppHeader
        variant="root"
        rightActions={[
          { key: 'downloads', icon: 'cloud-download-outline', onPress: () => navigation && navigation.navigate('Downloads') },
          { key: 'notifications', icon: 'notifications-outline', showDot: true, onPress: () => navigation && navigation.navigate('NotificationsSettings') },
          { key: 'profile', icon: 'person', onPress: () => navigation && navigation.navigate('Profile') },
        ]}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ marginBottom: 12 }}>
            <Text style={styles.mainTitle}>Mon bulletin</Text>
            <Text style={styles.mainSub}>Saisis tes notes : les moyennes, les crédits validés et la mention se calculent seuls.</Text>
          </View>
          {semestres.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              {semestres.map((s) => (
                <TouchableOpacity key={s._id} style={[styles.semChip, semestreId === s._id && styles.semChipOn]} onPress={() => setSemestreId(s._id)}>
                  <Text style={[styles.semChipText, semestreId === s._id && styles.semChipTextOn]}>
                    {s.numero ? `S${s.numero}` : s.nom}{s.courant ? ' · actuel' : ''}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {loading ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 40 }} />
          ) : error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : !data || data.ues.length === 0 ? (
            <Text style={styles.empty}>Le tableau de ce semestre n’est pas encore disponible.</Text>
          ) : (
            <>
              <Text style={styles.title}>{data.semestre.niveauNom} {data.semestre.optionNom}</Text>
              <Text style={styles.sub}>
                {data.semestre.numero ? `Semestre ${data.semestre.numero}` : data.semestre.nom} · seuil de validation d’une UE : {fmt(data.seuil)}/20
              </Text>
              <Text style={[styles.saveState, saveState === 'error' && { color: '#ef4444' }]}>
                {saveState === 'saving' ? 'Enregistrement…' : saveState === 'saved' ? '✓ Enregistré' : saveState === 'error' ? saveMsg : 'Tes notes restent privées et sont enregistrées automatiquement.'}
              </Text>

              {data.ues.map((ue, ui) => {
                const r = calc.ues[ui];
                const b = badge(r);
                return (
                  <View key={ue._id} style={styles.ueCard}>
                    <View style={styles.ueHead}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.ueName}>{ue.nom}</Text>
                        <Text style={styles.ueMeta}>{r.credits} crédit(s) · moyenne {fmt(r.moyenne)}</Text>
                      </View>
                      <View style={[styles.badge, { borderColor: b.color }]}>
                        <Text style={[styles.badgeText, { color: b.color }]}>{b.text}{r.valide ? ` · ${r.creditsValides} cr.` : ''}</Text>
                      </View>
                    </View>
                    {ue.items.map((it, ii) => renderEcu(it, ui, ii))}
                  </View>
                );
              })}

              <View style={styles.summary}>
                <Text style={styles.summaryTitle}>Résultat du semestre</Text>
                <Text style={styles.summaryLine}>Crédits validés : <Text style={styles.bold}>{calc.creditsValides} / {calc.totalCredits}</Text></Text>
                <Text style={styles.summaryLine}>
                  Moyenne : <Text style={styles.bold}>{calc.moyenneSemestre === null ? 'incomplète (il manque des notes)' : `${fmt(calc.moyenneSemestre)} / 20`}</Text>
                </Text>
                {calc.mention ? <Text style={styles.summaryLine}>Mention : <Text style={styles.bold}>{calc.mention}</Text></Text> : null}
              </View>

              <TouchableOpacity style={styles.pdfBtn} onPress={handlePdf} disabled={pdfBusy}>
                {pdfBusy ? <ActivityIndicator color={theme.mode === 'dark' ? '#070b14' : '#FFFFFF'} /> : <Text style={styles.pdfBtnText}>Télécharger le PDF</Text>}
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const getStyles = (theme) => {
  const onAccent = theme.mode === 'dark' ? '#070b14' : '#FFFFFF';
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    body: { padding: 16, paddingBottom: 120 },
    semChip: { borderWidth: 1, borderColor: theme.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, backgroundColor: theme.surfaceAlt },
    semChipOn: { backgroundColor: theme.accent, borderColor: theme.accent },
    semChipText: { color: theme.textPrimary, fontSize: 12, fontWeight: '600' },
    semChipTextOn: { color: onAccent, fontWeight: 'bold' },
    mainTitle: { fontSize: 24, fontWeight: 'bold', color: theme.textPrimary, marginBottom: 2 },
    mainSub: { fontSize: 11, color: theme.textSecondary || theme.textMuted, lineHeight: 15 },
    title: { color: theme.textPrimary, fontSize: 18, fontWeight: 'bold' },
    sub: { color: theme.textMuted, fontSize: 12, marginTop: 4 },
    saveState: { color: theme.textMuted, fontSize: 11, marginTop: 6, marginBottom: 14 },
    errorText: { color: '#ef4444', fontSize: 13, marginTop: 30, textAlign: 'center', lineHeight: 19 },
    empty: { color: theme.textMuted, fontSize: 13, marginTop: 30, textAlign: 'center' },
    ueCard: { backgroundColor: theme.surfaceAlt, borderRadius: 14, borderWidth: 1, borderColor: theme.border, padding: 14, marginBottom: 12 },
    ueHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    ueName: { color: theme.textPrimary, fontSize: 13, fontWeight: 'bold' },
    ueMeta: { color: theme.textMuted, fontSize: 11, marginTop: 2 },
    badge: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 8 },
    badgeText: { fontSize: 11, fontWeight: '700' },
    ecuRow: { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10, marginTop: 10 },
    ecuTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    ecuName: { color: theme.textPrimary, fontSize: 13, flex: 1, paddingRight: 8 },
    ecuCredits: { color: theme.textMuted, fontSize: 11 },
    inputsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    inputBox: { flex: 1 },
    inputLabel: { color: theme.textMuted, fontSize: 10, marginBottom: 4 },
    input: {
      borderWidth: 1, borderColor: theme.border, borderRadius: 10, backgroundColor: theme.background,
      color: theme.textPrimary, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14,
    },
    inputBad: { borderColor: '#ef4444' },
    moyenne: { color: theme.textPrimary, fontSize: 16, fontWeight: 'bold', paddingVertical: 8 },
    poidsLink: { color: theme.accent, fontSize: 11, marginTop: 8 },
    poidsEdit: { marginTop: 8 },
    poidsHint: { color: theme.textMuted, fontSize: 10, marginTop: 6, lineHeight: 14 },
    summary: { backgroundColor: theme.surfaceAlt, borderRadius: 14, borderWidth: 1, borderColor: theme.accent, padding: 16, marginTop: 4 },
    summaryTitle: { color: theme.textPrimary, fontSize: 14, fontWeight: 'bold', marginBottom: 8 },
    summaryLine: { color: theme.textPrimary, fontSize: 13, marginTop: 4 },
    bold: { fontWeight: 'bold' },
    pdfBtn: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 16 },
    pdfBtnText: { color: onAccent, fontSize: 14, fontWeight: 'bold' },
  });
};
