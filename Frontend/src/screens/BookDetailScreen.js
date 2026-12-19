import React, { useEffect, useState, useContext } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ActivityIndicator, ScrollView, Pressable, useWindowDimensions,
} from 'react-native';
import { MotiView, AnimatePresence } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { getBookDetail } from '../api/books';
import Book3D from '../components/book3d/Book3D';
import BookCover from '../components/BookCover';
import { CartContext } from '../context/CartContext';
import { coverFor } from '../theme/covers';
import { colors, radius, space, type, spring } from '../theme';

/** Fade/slide-in helper so each section arrives a beat after the previous one. */
const Enter = ({ delay = 0, children, style }) => (
  <MotiView
    from={{ opacity: 0, translateY: 12 }}
    animate={{ opacity: 1, translateY: 0 }}
    transition={{ ...spring, delay }}
    style={style}
  >
    {children}
  </MotiView>
);

export default function BookDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const { add } = useContext(CartContext);
  const { width } = useWindowDimensions();
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState(null); // { kind: 'ok' | 'error', text }

  useEffect(() => {
    getBookDetail(id)
      .then(setBook)
      .catch(() => setNotice({ kind: 'error', text: 'Could not load this book.' }))
      .finally(() => setLoading(false));
  }, [id]);

  // Hide the notice after a moment
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(null), 2200);
    return () => clearTimeout(t);
  }, [notice]);

  const handleAddToCart = async () => {
    setAdding(true);
    try {
      await add(id, 1);
      setNotice({ kind: 'ok', text: 'Added to your cart' });
    } catch (e) {
      setNotice({ kind: 'error', text: e.response?.data?.detail || 'Failed to add to cart' });
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color={colors.accent} />
      </SafeAreaView>
    );
  }
  if (!book) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={type.body}>{notice?.text || 'Book not found.'}</Text>
        <Pressable onPress={() => navigation.goBack()} style={{ marginTop: 16 }}><Text style={styles.link}>Go back</Text></Pressable>
      </SafeAreaView>
    );
  }

  const c = coverFor(book);
  const wide = width >= 760;
  const lowStock = book.stock > 0 && book.stock <= 3;
  const soldOut = book.stock <= 0;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.inner, wide && styles.innerWide]}>
          {/* ---- stage: the book's color, the 3D book floating, the flat cover tucked beside it */}
          <View style={[styles.stage, { backgroundColor: c.bg }, wide && styles.stageWide]}>
            <Book3D color={c.bg === '#1B1A17' ? '#2B2925' : c.bg} accent={c.accent} style={styles.book3d} />
            <MotiView
              from={{ opacity: 0, rotate: '-8deg', translateX: -20 }}
              animate={{ opacity: 1, rotate: '-6deg', translateX: 0 }}
              transition={{ ...spring, delay: 150 }}
              style={styles.flatCover}
            >
              <BookCover book={book} width={92} compact />
            </MotiView>
            <Pressable onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Pressable>
          </View>

          {/* ---- details */}
          <View style={[styles.content, wide && styles.contentWide]}>
            <Enter delay={80}>
              {!!book.category && <Text style={styles.category}>{book.category}</Text>}
              <Text style={styles.title}>{book.title}</Text>
              <Text style={styles.author}>by {book.author}</Text>
            </Enter>

            <Enter delay={160} style={styles.factsRow}>
              <Fact icon="pricetag-outline" text={`$${Number(book.price).toFixed(2)}`} />
              <Fact
                icon={soldOut ? 'close-circle-outline' : 'cube-outline'}
                text={soldOut ? 'Sold out' : lowStock ? `Only ${book.stock} left` : 'In stock'}
                tone={soldOut || lowStock ? colors.warning : colors.success}
              />
            </Enter>

            <Enter delay={240}>
              <Text style={styles.sectionTitle}>About this book</Text>
              <Text style={styles.description}>{book.description || 'No description yet.'}</Text>
            </Enter>

            <Enter delay={320}>
              <Pressable style={styles.tutorCard} onPress={() => navigation.navigate('Chat')} accessibilityRole="button">
                <Ionicons name="sparkles" size={18} color={colors.accent} />
                <Text style={styles.tutorText}>Questions about this topic? Ask the AI tutor</Text>
                <Ionicons name="arrow-forward" size={16} color={colors.ink} />
              </Pressable>
            </Enter>
          </View>
        </View>
      </ScrollView>

      {/* ---- sticky buy bar */}
      <View style={styles.bar}>
        <View>
          <Text style={styles.barLabel}>Price</Text>
          <Text style={styles.barPrice}>${Number(book.price).toFixed(2)}</Text>
        </View>
        <Pressable
          onPress={handleAddToCart}
          disabled={adding || soldOut}
          style={[styles.buy, (adding || soldOut) && { opacity: 0.5 }]}
          accessibilityRole="button"
          accessibilityLabel="Add to cart"
        >
          {adding ? <ActivityIndicator color="#fff" /> : (
            <>
              <Ionicons name="bag-add-outline" size={18} color="#fff" />
              <Text style={styles.buyText}>{soldOut ? 'Sold out' : 'Add to cart'}</Text>
            </>
          )}
        </Pressable>
      </View>

      {/* ---- toast */}
      <AnimatePresence>
        {notice && (
          <MotiView
            key={notice.text}
            from={{ opacity: 0, translateY: 20 }}
            animate={{ opacity: 1, translateY: 0 }}
            exit={{ opacity: 0, translateY: 20 }}
            transition={spring}
            style={[styles.toast, notice.kind === 'error' && { backgroundColor: '#8F2D1E' }]}
          >
            <Ionicons name={notice.kind === 'ok' ? 'checkmark-circle' : 'alert-circle'} size={18} color="#fff" />
            <Text style={styles.toastText}>{notice.text}</Text>
            {notice.kind === 'ok' && (
              <Pressable onPress={() => navigation.navigate('Cart')}><Text style={styles.toastLink}>View cart</Text></Pressable>
            )}
          </MotiView>
        )}
      </AnimatePresence>
    </SafeAreaView>
  );
}

function Fact({ icon, text, tone = colors.ink }) {
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={16} color={tone} />
      <Text style={[styles.factText, { color: tone }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.paper },
  link: { color: colors.accent, fontWeight: '700' },
  scroll: { paddingBottom: 120 },
  inner: { width: '100%', maxWidth: 1080, alignSelf: 'center' },
  innerWide: { flexDirection: 'row', padding: space.xl },

  stage: { height: 340, alignItems: 'center', justifyContent: 'center', borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl, overflow: 'hidden' },
  stageWide: { flex: 1, height: 520, borderRadius: radius.xl },
  book3d: { width: 240, height: 320 },
  flatCover: { position: 'absolute', left: 22, bottom: 22, borderRadius: 10, overflow: 'hidden', borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' },
  back: {
    position: 'absolute', top: 16, left: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center', justifyContent: 'center',
  },

  content: { padding: space.xl },
  contentWide: { flex: 1, paddingTop: 0, paddingLeft: space.xxl },
  category: { color: colors.accent, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 1.2 },
  title: { ...type.display, marginTop: 6 },
  author: { ...type.body, marginTop: 4, fontSize: 16 },
  factsRow: { flexDirection: 'row', marginTop: space.lg },
  fact: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1,
    borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 7, marginRight: space.sm,
  },
  factText: { marginLeft: 6, fontWeight: '700', fontSize: 13 },
  sectionTitle: { ...type.title, fontSize: 18, marginTop: space.xxl, marginBottom: space.sm },
  description: { ...type.body, fontSize: 16, lineHeight: 25 },
  tutorCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accentSoft, borderRadius: radius.md,
    padding: space.lg, marginTop: space.xl,
  },
  tutorText: { flex: 1, marginHorizontal: 10, fontWeight: '700', color: colors.ink },

  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xl, backgroundColor: colors.card,
    borderTopWidth: 1, borderTopColor: colors.line,
  },
  barLabel: { color: colors.inkMuted, fontSize: 12, fontWeight: '600' },
  barPrice: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  buy: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.ink, paddingHorizontal: 24, height: 52,
    borderRadius: radius.pill, minWidth: 170, justifyContent: 'center',
  },
  buyText: { color: '#fff', fontWeight: '800', marginLeft: 8, fontSize: 15 },

  toast: {
    position: 'absolute', left: 20, right: 20, bottom: 100, flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.ink, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 13, maxWidth: 520, alignSelf: 'center',
  },
  toastText: { color: '#fff', fontWeight: '700', marginLeft: 8, flex: 1 },
  toastLink: { color: '#E9C46A', fontWeight: '800' },
});
