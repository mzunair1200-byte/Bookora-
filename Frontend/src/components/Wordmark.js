import React from 'react';
import { Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { colors } from '../theme';

/** The "bookora." heading: tapping it opens the landing page. */
export default function Wordmark({ color = colors.ink }) {
  const navigation = useNavigation();
  return (
    <Pressable
      onPress={() => navigation.popTo('Landing')}
      style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
      accessibilityRole="link"
      accessibilityLabel="Bookora, go to the landing page"
    >
      <Text style={[styles.text, { color }]}>bookora<Text style={{ color: colors.accent }}>.</Text></Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  text: { fontSize: 26, fontWeight: '900', letterSpacing: -1.2 },
});
