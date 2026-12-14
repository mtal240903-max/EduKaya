import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

// Rappel pour les anciens comptes qui n'ont pas encore choisi leur parcours
// (ils gardent leur accès actuel en attendant).
export default function ProfileReminder({ navigation }) {
  const { theme } = useTheme();
  const { user } = useAuth();
  if (user?.role !== 'student' || user?.profil !== 'legacy') return null;
  const s = StyleSheet.create({
    box: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surfaceAlt, borderRadius: 14,
      borderWidth: 1, borderColor: theme.accent, padding: 14, marginBottom: 14,
    },
    title: { color: theme.textPrimary, fontSize: 13, fontWeight: '700' },
    sub: { color: theme.textMuted, fontSize: 11, marginTop: 2, lineHeight: 15 },
  });
  return (
    <TouchableOpacity style={s.box} onPress={() => navigation.navigate('AcademicProfile')} activeOpacity={0.85}>
      <Ionicons name="school-outline" size={22} color={theme.accent} style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={s.title}>Choisis ta faculté, ton option et ton semestre</Text>
        <Text style={s.sub}>Pour que l'app t'ouvre directement les contenus qui te concernent.</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </TouchableOpacity>
  );
}
