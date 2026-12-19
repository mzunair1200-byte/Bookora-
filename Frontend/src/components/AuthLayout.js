import React from 'react';
import {
  View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, SafeAreaView, useWindowDimensions,
} from 'react-native';
import { MotiView } from 'moti';
import { LinearGradient } from 'expo-linear-gradient';
import Photo from './Photo';
import { photos } from '../theme/photos';
import { colors, radius, space, spring } from '../theme';

/** The brand side of the auth screens: a Blender-rendered bookshelf with the pitch over a scrim. */
function Showcase({ wide }) {
  return (
    <Photo {...photos.shelf} style={[styles.showcase, wide ? styles.showcaseWide : styles.showcaseNarrow]}>
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(18,14,11,0.55)', 'rgba(18,14,11,0)', 'rgba(18,14,11,0.25)', 'rgba(18,14,11,0.94)']}
        locations={wide ? [0, 0.22, 0.5, 0.9] : [0, 0.3, 0.45, 0.95]}
        style={StyleSheet.absoluteFill}
      />
      <Text style={styles.wordmark}>bookora<Text style={{ color: colors.accent }}>.</Text></Text>
      <MotiView from={{ opacity: 0, translateY: 10 }} animate={{ opacity: 1, translateY: 0 }} transition={{ ...spring, delay: 120 }}>
        <Text style={[styles.tagline, !wide && styles.taglineNarrow]}>Books you buy.{'\n'}A tutor that explains them.</Text>
        {wide && (
          <Text style={styles.sub}>Shop programming and AI books, then ask the built-in AI tutor anything about them.</Text>
        )}
      </MotiView>
    </Photo>
  );
}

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

  showcase: { justifyContent: 'space-between' },
  showcaseNarrow: { height: 300, paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: 56, borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl },
  showcaseWide: { flex: 1.1, borderRadius: radius.xl, padding: 44, minHeight: 560 },
  wordmark: { fontSize: 26, fontWeight: '900', letterSpacing: -1.2, color: '#fff' },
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
