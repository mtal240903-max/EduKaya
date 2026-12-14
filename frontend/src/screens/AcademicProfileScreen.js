import React, { useState } from 'react';
import { View, Text, TouchableOpacity, SafeAreaView, ScrollView, Alert, ActivityIndicator, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import AppHeader from '../components/AppHeader';
import AcademicProfileForm from '../components/AcademicProfileForm';
import authService from '../services/authService';

// « Mon parcours » : faculté, option, semestre actuel.
//  - profil 'required' (compte récent) : choix obligatoire, pas de retour possible ;
//  - profil 'legacy'  (ancien compte)   : choix proposé, avec « Plus tard » ;
//  - profil 'complete'                  : récapitulatif + « Passer au semestre suivant ».
// Un choix déjà fait ne se modifie pas ici : il faut demander à un administrateur.
export default function AcademicProfileScreen({ navigation }) {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const { user, updateLocalUser } = useAuth();
  const [advancing, setAdvancing] = useState(false);

  const profil = user?.profil;
  const required = profil === 'required';

  const handleSubmit = async (payload) => {
    const updated = await authService.setAcademic(payload);
    updateLocalUser(updated);
    if (!required && navigation.canGoBack()) navigation.goBack();
  };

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
              Tu vois ton semestre, les précédents et le suivant. Une erreur de faculté, d'option ou de semestre ?
              Demande à un administrateur via Aide et support : il pourra la corriger.
            </Text>
          </>
        ) : (
          <>
            {!required && (
              <Text style={styles.hint}>
                Choisis ta faculté, ton option et ton semestre : l'app t'ouvrira les contenus qui te concernent.
                Une fois enregistré, ce choix ne se modifie plus seul.
              </Text>
            )}
            <AcademicProfileForm submitLabel="Enregistrer mon parcours" onSubmit={handleSubmit} />
            {!required && (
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
  hint: { color: theme.textMuted, fontSize: 12, lineHeight: 18, marginTop: 14 },
  laterBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  laterText: { color: theme.textMuted, fontSize: 13 },
});
