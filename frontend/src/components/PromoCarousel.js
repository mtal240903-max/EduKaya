import React, { useEffect, useRef, useState, useCallback } from 'react';
import { StyleSheet, View, FlatList, Image } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useTheme } from '../context/ThemeContext';

// 🟢 Affiches de présentation d'EduKaya, qui défilent automatiquement sur la page
// d'accueil. Les images vivent dans assets/promo/ : pour en changer une, il suffit de
// remplacer le fichier (même nom) — ou d'ajouter une ligne dans cette liste.
const SLIDES = [
  { key: 'promo-1', source: require('../../assets/promo/promo-1.jpg'), label: 'Tout commence avec EduKaya' },
  { key: 'promo-2', source: require('../../assets/promo/promo-2.jpg'), label: 'Une application complète pour réussir' },
  { key: 'promo-3', source: require('../../assets/promo/promo-3.jpg'), label: 'Spécial L1 et L2 Tronc commun' },
  { key: 'promo-4', source: require('../../assets/promo/promo-4.jpg'), label: 'Pourquoi choisir EduKaya' },
  { key: 'promo-5', source: require('../../assets/promo/promo-5.jpg'), label: 'Télécharge EduKaya maintenant' },
  { key: 'promo-6', source: require('../../assets/promo/promo-6.jpg'), label: 'Une communauté étudiante connectée' },
];
const COUNT = SLIDES.length;
// Une copie de la 1ʳᵉ affiche en fin de liste : le défilement revient au début
// en continuant dans le même sens (pas de « rembobinage » à travers les 5 autres).
const DATA = [...SLIDES, { ...SLIDES[0], key: 'promo-1-loop' }];

const AUTO_DELAY_MS = 4000;

export default function PromoCarousel() {
  const { theme } = useTheme();
  const styles = getStyles(theme);
  const isFocused = useIsFocused();
  const listRef = useRef(null);
  const indexRef = useRef(0);
  const jumpTimer = useRef(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false); // vrai pendant que l'utilisateur fait glisser

  const goTo = useCallback((index, animated = true) => {
    if (!width) return;
    listRef.current?.scrollToOffset({ offset: index * width, animated });
  }, [width]);

  // Retour discret au début quand on atteint la copie de la 1ʳᵉ affiche.
  const settleIfLoop = useCallback(() => {
    if (indexRef.current >= COUNT) {
      indexRef.current = 0;
      goTo(0, false);
    }
    setActive(indexRef.current % COUNT);
  }, [goTo]);

  // Défilement automatique : seulement quand l'écran est visible et que personne ne touche.
  useEffect(() => {
    if (!isFocused || paused || !width) return undefined;
    const timer = setInterval(() => {
      const next = indexRef.current + 1;
      indexRef.current = next;
      goTo(next, true);
      setActive(next % COUNT);
      if (next >= COUNT) {
        clearTimeout(jumpTimer.current);
        jumpTimer.current = setTimeout(settleIfLoop, 600);
      }
    }, AUTO_DELAY_MS);
    return () => clearInterval(timer);
  }, [isFocused, paused, width, goTo, settleIfLoop]);

  useEffect(() => () => clearTimeout(jumpTimer.current), []);

  const onMomentumEnd = (event) => {
    if (!width) return;
    indexRef.current = Math.round(event.nativeEvent.contentOffset.x / width);
    settleIfLoop();
    setPaused(false);
  };

  return (
    <View style={styles.wrapper} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <FlatList
          ref={listRef}
          data={DATA}
          keyExtractor={(item) => item.key}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          onScrollBeginDrag={() => setPaused(true)}
          onMomentumScrollEnd={onMomentumEnd}
          renderItem={({ item, index }) => (
            <Image
              source={item.source}
              style={{ width, height: width }}
              resizeMode="cover"
              accessible
              accessibilityLabel={`Affiche ${(index % COUNT) + 1} sur ${COUNT} : ${item.label}`}
            />
          )}
        />
      ) : null}

      <View style={styles.dots} pointerEvents="none">
        {SLIDES.map((s, i) => (
          <View key={s.key} style={[styles.dot, i === active && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

const getStyles = (theme) => StyleSheet.create({
  wrapper: {
    width: '100%', aspectRatio: 1, borderRadius: 20, overflow: 'hidden',
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, marginBottom: 20,
  },
  dots: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)', borderWidth: 1, borderColor: 'rgba(16,32,63,0.25)' },
  dotActive: { width: 20, backgroundColor: theme.accent, borderColor: theme.accent },
});
