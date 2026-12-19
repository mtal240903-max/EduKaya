import React, { useState } from 'react';
import { View, Text, TouchableOpacity, SafeAreaView, ScrollView, Alert, ActivityIndicator, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import AppHeader from '../components/AppHeader';
import AcademicProfileForm from '../components/AcademicProfileForm';
import authService from '../services/authService';

// « Mon parcours » : faculté, option, semestre actuel.
//  - profil 'required' (compte récent) : on invite à choisir son parcours (rappel sur l'accueil), avec « Plus tard » ;
//  - profil 'legacy'  (ancien compte)   : même chose, l'accès actuel est conservé en attendant ;
//  - profil 'complete'                  : récapitulatif, « Passer au semestre suivant » et
//    « Changer de faculté, de cycle ou d'option » (nombre de changements limité).
export default function AcademicProfileScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const { user, updateLocalUser } = useAuth();
  const [advancing, setAdvancing] = useState(false);
  const [changing, setChanging] = useState(false); // formulaire « Changer de parcours » ouvert

  const profil = user?.profil;
  const required = profil === 'required';

  const handleSubmit = async (payload) => {
    const updated = await authService.setAcademic(payload);
    updateLocalUser(updated);
    if (navigation.canGoBack()) navigation.goBack();
  };

  const quota = user?.quotaParcours;
  const handleChange = (payload) => new Promise((resolve, reject) => {
    Alert.alert(
      'Changer de parcours ?',
      `Tu n'auras accès qu'aux contenus et au bulletin du nouveau parcours. Tes notes actuelles ne sont pas supprimées : elles réapparaîtront si tu reviens. Il te restera ${Math.max(0, (quota?.restants ?? 1) - 1)} changement(s) sur ${quota?.max ?? 2} pour les ${Math.round((quota?.windowDays ?? 365) / 30)} prochains mois.`,
      [
        { text: 'Annuler', style: 'cancel', onPress: () => resolve() },
        {
          text: 'Confirmer',
          onPress: async () => {
            try {
              const updated = await authService.changeParcours(payload);
              updateLocalUser(updated);
              setChanging(false);
              resolve();
            } catch (e) { reject(e); }
          },
        },
      ]
    );
  });

  const handleNextSemester = () => {
    Alert.alert(
      'Passer au semestre suivant ?',
      `Tu passeras du semestre ${user.semestreActuel} au semestre ${user.semestreActuel + 1}. Tu ne pourras plus le faire pendant environ 4 mois.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Confirmer',
          onPress: async () => {
            setAdvancing(true);
            try {
              const updated = await authService.nextSemester();
              updateLocalUser(updated);
            } catch (e) {
              Alert.alert('Pas pour le moment', e.message || 'Impossible de changer de semestre.');
            } finally {
              setAdvancing(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {required ? (
        <View style={styles.requiredHeader}>
          <Text style={styles.requiredTitle}>Bienvenue sur EduKaya 👋</Text>
          <Text style={styles.requiredSub}>Dis-nous où tu en es pour ouvrir les bons contenus.</Text>
        </View>
      ) : (
        <AppHeader variant="back" title="Mon parcours" subtitle="Faculté, option, semestre" navigation={navigation} />
      )}

      <ScrollView contentContainerStyle={styles.body}>
        {profil === 'complete' ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Faculté</Text>
              <Text style={styles.cardValue}>{user.faculteNom || '—'}</Text>
              <Text style={styles.cardLabel}>Option</Text>
              <Text style={styles.cardValue}>{user.optionNom || '—'}</Text>
              <Text style={styles.cardLabel}>Semestre actuel</Text>
              <Text style={styles.cardValue}>Semestre {user.semestreActuel}</Text>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleNextSemester} disabled={advancing}>
              {advancing ? <ActivityIndicator color={theme.mode === 'dark' ? '#070b14' : '#FFFFFF'} /> : <Text style={styles.primaryBtnText}>Passer au semestre suivant</Text>}
            </TouchableOpacity>
            <Text style={styles.hint}>
              Tu vois ton semestre, les précédents et le suivant. Le tronc commun de ta faculté s'ouvre automatiquement en Licence.
            </Text>

            <View style={styles.sep} />
            {changing ? (
              <>
                <Text style={styles.sectionTitle}>Changer de parcours</Text>
                <Text style={styles.hint}>
                  Faculté, cycle (Licence ou Master) ou option. {quota ? `Il te reste ${quota.restants} changement(s) sur ${quota.max} (période de ${Math.round(quota.windowDays / 30)} mois).` : ''}
                </Text>
                <AcademicProfileForm
                  initial={{ faculte: user.faculte, option: user.option, specialite: user.specialite, semestreActuel: user.semestreActuel }}
                  submitLabel="Valider le changement"
                  onSubmit={handleChange}
                />
                <TouchableOpacity style={styles.laterBtn} onPress={() => setChanging(false)}>
                  <Text style={styles.laterText}>Annuler</Text>
                </TouchableOpacity>
              </>
            ) : quota && quota.restants <= 0 ? (
              <Text style={styles.hint}>
                Tu as utilisé tes {quota.max} changements de parcours.
                {quota.prochainLe ? ` Prochain changement possible le ${new Date(quota.prochainLe).toLocaleDateString('fr-FR')}.` : ''}
                {' '}Une erreur ? Demande à un administrateur via Aide et support.
              </Text>
            ) : (
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setChanging(true)}>
                <Text style={styles.secondaryBtnText}>Changer de faculté, de cycle ou d'option</Text>
                {quota ? <Text style={styles.hint}>Il te reste {quota.restants} changement(s) sur {quota.max}.</Text> : null}
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <Text style={styles.hint}>
              Choisis ta faculté, ton cycle (Licence ou Master), ton option et ton semestre : l'app t'ouvrira les contenus qui te concernent.
              Tu pourras changer de parcours plus tard, un nombre limité de fois.
            </Text>
            <AcademicProfileForm submitLabel="Enregistrer mon parcours" onSubmit={handleSubmit} />
            {navigation.canGoBack() && (
              <TouchableOpacity style={styles.laterBtn} onPress={() => navigation.goBack()}>
                <Text style={styles.laterText}>Plus tard</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const getStyles = (theme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  requiredHeader: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 6 },
  requiredTitle: { color: theme.textPrimary, fontSize: 22, fontWeight: 'bold' },
  requiredSub: { color: theme.textMuted, fontSize: 13, marginTop: 6 },
  body: { padding: 20, paddingBottom: 80 },
  card: { backgroundColor: theme.surfaceAlt, borderRadius: 14, borderWidth: 1, borderColor: theme.border, padding: 16, marginBottom: 18 },
  cardLabel: { color: theme.textMuted, fontSize: 11, marginTop: 10 },
  cardValue: { color: theme.textPrimary, fontSize: 15, fontWeight: '700', marginTop: 2 },
  primaryBtn: { backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryBtnText: { color: theme.mode === 'dark' ? '#070b14' : '#FFFFFF', fontSize: 14, fontWeight: 'bold' },
  sep: { height: 1, backgroundColor: theme.border, marginVertical: 22 },
  sectionTitle: { color: theme.textPrimary, fontSize: 16, fontWeight: 'bold' },
  secondaryBtn: { borderWidth: 1, borderColor: theme.border, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14, alignItems: 'center', backgroundColor: theme.surfaceAlt },
  secondaryBtnText: { color: theme.textPrimary, fontSize: 14, fontWeight: '600' },
  hint: { color: theme.textMuted, fontSize: 12, lineHeight: 18, marginTop: 14 },
  laterBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  laterText: { color: theme.textMuted, fontSize: 13 },
});
