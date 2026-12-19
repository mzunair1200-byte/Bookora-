import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, SafeAreaView, useWindowDimensions,
} from 'react-native';
import { MotiView } from 'moti';
import Book3D from './book3d/Book3D';
import BookCover from './BookCover';
import { colors, radius, space, spring } from '../theme';

// A few sample covers that drift in around the 3D book, like a pinboard.
const SAMPLE = [
  { title: 'Learning React', author: 'Alex Banks' },
  { title: 'Natural Language Processing', author: 'J. Eisenstein' },
  { title: 'Clean Architecture', author: 'R. C. Martin' },
];

function Showcase({ wide }) {
  return (
    <View style={[styles.showcase, wide ? styles.showcaseWide : styles.showcaseNarrow]}>
      <Text style={styles.wordmark}>bookora<Text style={{ color: colors.accent }}>.</Text></Text>

      <View style={wide ? styles.stageWide : styles.stageNarrow}>
        {wide && SAMPLE.map((b, i) => (
          <MotiView
            key={b.title}
            from={{ opacity: 0, translateY: 30, rotate: `${[-10, 8, -4][i]}deg` }}
            animate={{ opacity: 1, translateY: 0, rotate: `${[-8, 6, -3][i]}deg` }}
            transition={{ ...spring, delay: 200 + i * 120 }}
            style={[styles.pin, PIN_SPOTS[i]]}
          >
            <BookCover book={b} width={140} compact />
          </MotiView>
        ))}
        <Book3D color="#E9C46A" accent="#E4572E" style={wide ? styles.bookWide : styles.bookNarrow} />
      </View>

      <MotiView from={{ opacity: 0, translateY: 10 }} animate={{ opacity: 1, translateY: 0 }} transition={{ ...spring, delay: 120 }}>
        <Text style={[styles.tagline, !wide && styles.taglineNarrow]}>Books you buy.{'\n'}A tutor that explains them.</Text>
        {wide && (
          <Text style={styles.sub}>Shop programming and AI books, then ask the built-in AI tutor anything about them.</Text>
        )}
      </MotiView>
    </View>
  );
}

const PIN_SPOTS = [
  { top: '6%', left: '4%' },
  { top: '14%', right: '2%' },
  { bottom: '2%', left: '16%' },
];

/** Shared shell for Login / Register: showcase panel + form card, responsive. */
export default function AuthLayout({ title, subtitle, children }) {
  const { width } = useWindowDimensions();
  const wide = width >= 860;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={[styles.scroll, wide && styles.scrollWide]} keyboardShouldPersistTaps="handled">
          <Showcase wide={wide} />
          <View style={[styles.formSide, wide && styles.formSideWide]}>
            <MotiView
              from={{ opacity: 0, translateY: 16 }}
              animate={{ opacity: 1, translateY: 0 }}
              transition={{ ...spring, delay: 80 }}
              style={[styles.card, !wide && styles.cardNarrow]}
            >
              <Text style={styles.title}>{title}</Text>
              {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
              <View style={{ marginTop: space.xl }}>{children}</View>
            </MotiView>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { flexGrow: 1 },
  scrollWide: { flexDirection: 'row', padding: space.xl, minHeight: '100%' },

  showcase: { backgroundColor: colors.ink, overflow: 'hidden' },
  showcaseNarrow: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: 56, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  showcaseWide: { flex: 1.1, borderRadius: radius.xl, padding: 44, justifyContent: 'space-between' },
  wordmark: { fontSize: 26, fontWeight: '900', letterSpacing: -1.2, color: '#fff' },
  stageNarrow: { height: 170, alignItems: 'center', justifyContent: 'center' },
  stageWide: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 380 },
  bookNarrow: { width: 150, height: 170 },
  bookWide: { width: 300, height: 380 },
  pin: { position: 'absolute', borderRadius: 12, overflow: 'hidden', opacity: 0.95 },
  tagline: { color: '#fff', fontSize: 34, lineHeight: 38, fontWeight: '900', letterSpacing: -1 },
  taglineNarrow: { fontSize: 24, lineHeight: 28, textAlign: 'center' },
  sub: { color: 'rgba(255,255,255,0.7)', fontSize: 15, lineHeight: 22, marginTop: 12, maxWidth: 420 },

  formSide: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  formSideWide: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingLeft: space.xxl },
  card: { width: '100%', maxWidth: 420, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
  cardNarrow: { marginTop: -32, alignSelf: 'center' },
  title: { fontSize: 26, fontWeight: '900', letterSpacing: -0.8, color: colors.ink },
  subtitle: { fontSize: 15, color: colors.inkSoft, marginTop: 4 },
});
