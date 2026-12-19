import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MotiView } from 'moti';
import { Easing } from 'react-native-reanimated';
import Book3D from './book3d/Book3D';
import { coverFor } from '../theme/covers';
import { easeOut } from '../theme';

const enter = { type: 'timing', duration: 450, easing: Easing.bezier(...easeOut) };

/**
 * The 3D book over a reading table at night. The room takes its colour from the book:
 * its cover, blurred far out of focus, so every book lights its own page.
 */
export default function BookStage({ book, style, children }) {
  const c = coverFor(book);
  return (
    <View style={[styles.stage, style]}>
      {book.cover_url
        ? <Image source={{ uri: book.cover_url }} blurRadius={46} style={styles.ambient} resizeMode="cover" />
        : <View style={[styles.ambient, { backgroundColor: c.bg }]} />}
      <LinearGradient
        colors={['rgba(20,14,11,0.82)', 'rgba(20,14,11,0.42)', 'rgba(20,14,11,0.86)']}
        locations={[0, 0.5, 0.82]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.lamp} />
      <LinearGradient colors={['#3B2A20', '#17100C']} style={styles.table} />
      <View style={styles.tableEdge} />
      <View style={styles.shadow} />
      <MotiView from={{ opacity: 0, translateY: 22 }} animate={{ opacity: 1, translateY: 0 }} transition={enter} style={StyleSheet.absoluteFill}>
        <Book3D
          color={c.bg === '#1B1A17' ? '#2B2925' : c.bg}
          accent={c.accent}
          coverUrl={book.cover_url}
          style={styles.book}
        />
      </MotiView>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden', backgroundColor: '#17100C' },
  // Oversized, so the blur never shows a soft edge inside the frame
  ambient: { position: 'absolute', top: '-25%', left: '-25%', width: '150%', height: '150%', filter: 'blur(46px)' },
  lamp: {
    position: 'absolute', top: '14%', left: '24%', width: '52%', height: '58%', borderRadius: 999,
    backgroundColor: 'rgba(255,214,170,0.26)', filter: 'blur(56px)',
  },
  // Smaller than the stage, so the book stands on the table with room around it
  book: { position: 'absolute', left: 0, right: 0, top: '10%', bottom: '7%' },
  table: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '19%' },
  tableEdge: { position: 'absolute', left: 0, right: 0, bottom: '19%', height: 1, backgroundColor: 'rgba(255,220,185,0.22)' },
  shadow: {
    position: 'absolute', bottom: '12%', left: '31%', width: '38%', height: 26, borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.65)', filter: 'blur(13px)',
  },
});
