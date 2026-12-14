import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

// Raccourci vers le bulletin de notes, affiché sur l'accueil des étudiants qui ont choisi leur parcours.
export default function BulletinShortcut({ navigation }) {
  const { theme } = useTheme();
  const { user } = useAuth();
  if (user?.role !== 'student' || user?.profil !== 'complete') return null;
  const s = StyleSheet.create({
    box: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.surfaceAlt, borderRadius: 14, borderWidth: 1, borderColor: theme.border, padding: 14, marginBottom: 14 },
    title: { color: theme.textPrimary, fontSize: 13, fontWeight: '700' },
    sub: { color: theme.textMuted, fontSize: 11, marginTop: 2 },
  });
  return (
    <TouchableOpacity style={s.box} onPress={() => navigation.navigate('Bulletin')} activeOpacity={0.85}>
      <Ionicons name="document-text-outline" size={22} color={theme.accent} style={{ marginRight: 12 }} />
      <View style={{ flex: 1 }}>
        <Text style={s.title}>Mon bulletin de notes</Text>
        <Text style={s.sub}>Saisis tes notes, vois tes moyennes et tes crédits validés.</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </TouchableOpacity>
  );
}
