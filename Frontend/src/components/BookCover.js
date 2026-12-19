import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { coverFor } from '../theme/covers';

// A typographic book cover drawn with plain Views (works on phone + web, no images).
export default function BookCover({ book, width, style, compact = false }) {
  const c = coverFor(book);
  const height = width ? width * c.ratio : undefined;
  // Scale type and padding with the cover so long words fit on small covers
  const titleSize = compact ? Math.max(13, Math.min(17, (width || 160) * 0.095)) : 26;
  const pad = compact && width && width < 150 ? 12 : 16;

  return (
    <View style={[styles.cover, { backgroundColor: c.bg, width, height, aspectRatio: width ? undefined : 1 / c.ratio }, style]}>
      {/* decorative layer */}
      {c.layout === 'band' && <View style={[styles.band, { backgroundColor: c.accent }]} />}
      {c.layout === 'circle' && (
        <View style={[styles.circle, { backgroundColor: c.accent, width: (width || 160) * 0.62, height: (width || 160) * 0.62 }]} />
      )}
      {c.layout === 'stripes' && (
        <View style={styles.stripes}>
          {[0, 1, 2].map((i) => <View key={i} style={[styles.stripe, { backgroundColor: c.accent, opacity: 1 - i * 0.28 }]} />)}
        </View>
      )}

      {/* spine shadow on the left edge, makes it read as a book */}
      <View style={styles.spine} />

      <View style={[styles.text, { padding: pad, paddingLeft: pad + 4 }]}>
        <Text style={[styles.title, { color: c.fg, fontSize: titleSize, lineHeight: titleSize * 1.12 }]} numberOfLines={compact ? 4 : 5}>
          {book.title}
        </Text>
        <Text style={[styles.author, { color: c.fg }]} numberOfLines={1}>{book.author}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', justifyContent: 'flex-end' },
  band: { position: 'absolute', left: 0, right: 0, top: '38%', height: 10 },
  circle: { position: 'absolute', top: '12%', right: '-14%', borderRadius: 999 },
  stripes: { position: 'absolute', top: 18, left: 18, right: 18 },
  stripe: { height: 5, borderRadius: 3, marginBottom: 6 },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, backgroundColor: 'rgba(0,0,0,0.14)' },
  text: { padding: 16, paddingLeft: 20 },
  title: { fontWeight: '800', letterSpacing: -0.3 },
  author: { marginTop: 6, fontSize: 12, fontWeight: '600', opacity: 0.8, textTransform: 'uppercase', letterSpacing: 0.8 },
});
