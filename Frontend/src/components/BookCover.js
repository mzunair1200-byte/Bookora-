import React, { useState } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { MotiView } from 'moti';
import { coverFor } from '../theme/covers';

/**
 * A book cover.
 * - If the book has a `cover_url`, the photo fades in over the generated cover, which acts
 *   as the placeholder while it loads and stays if the image fails (offline, dead link).
 * - Otherwise a typographic cover is drawn with plain Views.
 * The size is fixed before anything loads, so nothing around it shifts.
 */
export default function BookCover({ book, width, style, compact = false }) {
  const c = coverFor(book);
  const [img, setImg] = useState('loading'); // loading | ready | failed
  const height = width ? width * c.ratio : undefined;
  const showImage = !!book.cover_url && img !== 'failed';
  // Scale type and padding with the cover so long words fit on small covers
  const titleSize = compact ? Math.max(13, Math.min(17, (width || 160) * 0.095)) : 26;
  const pad = compact && width && width < 150 ? 12 : 16;
  const tiny = width && width < 90; // thumbnails: no text, just colour + shape

  return (
    <View style={[styles.cover, { backgroundColor: c.bg, width, height, aspectRatio: width ? undefined : 1 / c.ratio }, style]}>
      {/* decorative layer */}
      {c.layout === 'band' && <View style={[styles.band, { backgroundColor: c.accent }]} />}
      {c.layout === 'circle' && (
        <View style={[styles.circle, { backgroundColor: c.accent, width: (width || 160) * 0.62, height: (width || 160) * 0.62 }]} />
      )}
      {c.layout === 'stripes' && (
        <View style={[styles.stripes, tiny && styles.stripesTiny]}>
          {[0, 1, 2].map((i) => <View key={i} style={[styles.stripe, tiny && styles.stripeTiny, { backgroundColor: c.accent, opacity: 1 - i * 0.28 }]} />)}
        </View>
      )}

      {!tiny && !showImage && (
        <View style={[styles.text, { padding: pad, paddingLeft: pad + 4 }]}>
          <Text style={[styles.title, { color: c.fg, fontSize: titleSize, lineHeight: titleSize * 1.12 }]} numberOfLines={compact ? 4 : 5}>
            {book.title}
          </Text>
          <Text style={[styles.author, { color: c.fg }]} numberOfLines={1}>{book.author}</Text>
        </View>
      )}

      {showImage && (
        <MotiView
          style={StyleSheet.absoluteFill}
          animate={{ opacity: img === 'ready' ? 1 : 0 }}
          transition={{ type: 'timing', duration: 220 }}
        >
          <Image
            source={{ uri: book.cover_url }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onLoad={() => setImg('ready')}
            onError={() => setImg('failed')}
            accessibilityIgnoresInvertColors
          />
        </MotiView>
      )}

      {/* spine shadow on the left edge + a 1px inner edge so light covers don't bleed into the page */}
      <View style={styles.spine} pointerEvents="none" />
      <View style={styles.edge} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', justifyContent: 'flex-end' },
  band: { position: 'absolute', left: 0, right: 0, top: '38%', height: 10 },
  circle: { position: 'absolute', top: '12%', right: '-14%', borderRadius: 999 },
  stripes: { position: 'absolute', top: 18, left: 18, right: 18 },
  stripesTiny: { top: 8, left: 8, right: 8 },
  stripe: { height: 5, borderRadius: 3, marginBottom: 6 },
  stripeTiny: { height: 3, marginBottom: 3 },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 7, backgroundColor: 'rgba(0,0,0,0.14)' },
  edge: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)' },
  text: { padding: 16, paddingLeft: 20 },
  title: { fontWeight: '800', letterSpacing: -0.3 },
  author: { marginTop: 6, fontSize: 12, fontWeight: '600', opacity: 0.8, textTransform: 'uppercase', letterSpacing: 0.8 },
});
