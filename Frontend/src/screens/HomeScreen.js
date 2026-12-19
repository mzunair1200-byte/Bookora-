import React, { useEffect, useMemo, useState, useContext, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, SafeAreaView, TextInput, Pressable,
  RefreshControl, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { MotiView, AnimatePresence } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { getBooks } from '../api/books';
import BookCard from '../components/BookCard';
import { LinearGradient } from 'expo-linear-gradient';
import Photo from '../components/Photo';
import Wordmark from '../components/Wordmark';
import FloatingCard from '../components/FloatingCard';
import { photos } from '../theme/photos';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';
import { coverFor } from '../theme/covers';
import { colors, radius, space, type, spring } from '../theme';

const MAX_CONTENT_WIDTH = 1080;
const GAP = 14;
const CARD_TEXT_HEIGHT = 46; // meta row + gap under each cover, used to balance columns

/** Split books into N columns, always adding to the shortest one (classic masonry). */
function masonry(books, columns, colWidth) {
  const cols = Array.from({ length: columns }, () => ({ height: 0, items: [] }));
  books.forEach((book, i) => {
    const shortest = cols.reduce((a, b) => (b.height < a.height ? b : a));
    shortest.items.push({ book, index: i });
    shortest.height += colWidth * coverFor(book).ratio + CARD_TEXT_HEIGHT;
  });
  return cols;
}

export default function HomeScreen({ navigation }) {
  const { logout, user } = useContext(AuthContext);
  const { cartCount, add } = useContext(CartContext);
  const { width: screenW } = useWindowDimensions();

  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [category, setCategory] = useState(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async ({ search, cat } = {}) => {
    try {
      const data = await getBooks({ search: search || undefined, category: cat || undefined, limit: 60 });
      setBooks(data);
      setError('');
      // Category pills come from the unfiltered catalog so they don't disappear while filtering
      if (!search && !cat) setCategories([...new Set(data.map((b) => b.category).filter(Boolean))].sort());
    } catch (e) {
      setError('Could not load books. Pull down to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Debounced search: wait until typing pauses before hitting the API
  useEffect(() => {
    const t = setTimeout(() => load({ search: query.trim(), cat: category }), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [query, category, load]);

  // Responsive Pinterest grid: more columns on wider screens
  const contentW = Math.min(screenW, MAX_CONTENT_WIDTH) - space.lg * 2;
  const columns = contentW >= 860 ? 4 : contentW >= 560 ? 3 : 2;
  const colWidth = (contentW - GAP * (columns - 1)) / columns;
  const cols = useMemo(() => masonry(books, columns, colWidth), [books, columns, colWidth]);
  const firstName = (user?.full_name || '').split(' ')[0];
  const heroWide = contentW >= 700; // text beside the subject; below it on phones

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load({ search: query.trim(), cat: category }); }} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.inner, { maxWidth: MAX_CONTENT_WIDTH }]}>
          {/* ---- top bar */}
          <View style={styles.topBar}>
            <Wordmark />
            <View style={styles.topActions}>
              <IconButton icon="receipt-outline" label="Order history" onPress={() => navigation.navigate('OrderHistory')} />
              {user?.is_admin && (
                <IconButton icon="shield-checkmark-outline" label="Admin dashboard" onPress={() => navigation.navigate('AdminDashboard')} />
              )}
              <View>
                <IconButton icon="bag-handle-outline" label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`} onPress={() => navigation.navigate('Cart')} />
                <AnimatePresence>
                  {cartCount > 0 && (
                    <MotiView
                      key={cartCount}
                      from={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.4, opacity: 0 }}
                      transition={spring}
                      style={styles.badge}
                    >
                      <Text style={styles.badgeText}>{cartCount > 99 ? '99+' : cartCount}</Text>
                    </MotiView>
                  )}
                </AnimatePresence>
              </View>
              <IconButton icon="person-circle-outline" label="Profile" onPress={() => navigation.navigate('Profile')} />
              <IconButton icon="log-out-outline" label="Log out" onPress={logout} />
            </View>
          </View>

          {/* ---- hero: a full-bleed photo (Blender render) with the tutor pitch over its dark side */}
          <MotiView
            from={{ opacity: 0, translateY: 14 }}
            animate={{ opacity: 1, translateY: 0 }}
            transition={spring}
            style={styles.heroWrap}
          >
            <FloatingCard>
              <Photo
                {...photos.desk}
                focus={heroWide ? photos.desk.focus : { x: 0.6, y: 0.42 }}
                style={[styles.hero, heroWide ? styles.heroWide : styles.heroNarrow]}
              >
                {/* Scrim: darkens only where the text sits (left on wide screens, bottom on phones) */}
                <LinearGradient
                  pointerEvents="none"
                  colors={heroWide
                    ? ['rgba(20,16,12,0.92)', 'rgba(20,16,12,0.6)', 'rgba(20,16,12,0)']
                    : ['rgba(20,16,12,0)', 'rgba(20,16,12,0.55)', 'rgba(20,16,12,0.94)']}
                  locations={heroWide ? [0, 0.38, 0.62] : [0.25, 0.5, 0.78]}
                  start={heroWide ? { x: 0, y: 0.5 } : { x: 0.5, y: 0 }}
                  end={heroWide ? { x: 1, y: 0.5 } : { x: 0.5, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={[styles.heroText, heroWide ? styles.heroTextWide : styles.heroTextNarrow]}>
                  <Text style={styles.heroKicker}>{firstName ? `Hi ${firstName}` : 'Welcome'}</Text>
                  <Text style={[styles.heroTitle, heroWide && styles.heroTitleWide]}>Buy the book.{'\n'}Ask Sage.</Text>
                  <Text style={styles.heroBody}>Stuck on a chapter? Sage, your AI tutor, explains it step by step.</Text>
                  <Pressable
                    style={({ pressed, hovered }) => [styles.heroCta, hovered && styles.heroCtaHover, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
                    onPress={() => navigation.navigate('Chat')}
                    accessibilityRole="button"
                  >
                    <Ionicons name="sparkles" size={16} color={colors.ink} />
                    <Text style={styles.heroCtaText}>Ask Sage</Text>
                  </Pressable>
                </View>
              </Photo>
            </FloatingCard>
          </MotiView>

          {/* ---- search */}
          <View style={styles.search}>
            <Ionicons name="search" size={18} color={colors.inkMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search titles or authors"
              placeholderTextColor={colors.inkMuted}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search books"
            />
            {!!query && (
              <Pressable onPress={() => setQuery('')} accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={18} color={colors.inkMuted} />
              </Pressable>
            )}
          </View>

          {/* ---- category pills */}
          {categories.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
              {[null, ...categories].map((c) => {
                const active = category === c;
                return (
                  <Pressable key={c || 'all'} onPress={() => setCategory(c)} accessibilityRole="button" accessibilityState={{ selected: active }}>
                    <MotiView
                      animate={{ backgroundColor: active ? colors.ink : colors.card }}
                      transition={{ type: 'timing', duration: 180 }}
                      style={styles.pill}
                    >
                      <Text style={[styles.pillText, active && { color: '#fff' }]}>{c || 'All'}</Text>
                    </MotiView>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* ---- masonry grid */}
          {loading ? (
            <ActivityIndicator size="large" color={colors.accent} style={{ marginTop: 48 }} />
          ) : error ? (
            <Text style={styles.empty}>{error}</Text>
          ) : books.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="book-outline" size={34} color={colors.inkMuted} />
              <Text style={styles.empty}>{query || category ? 'No books match that.' : 'No books in the store yet.'}</Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {cols.map((col, ci) => (
                <View key={ci} style={{ width: colWidth, marginLeft: ci ? GAP : 0 }}>
                  {col.items.map(({ book, index }) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      width={colWidth}
                      index={index}
                      onPress={() => navigation.navigate('BookDetail', { id: book.id })}
                      onQuickAdd={(b) => add(b.id, 1)}
                    />
                  ))}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* ---- floating tutor button */}
      <MotiView
        from={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ ...spring, delay: 350 }}
        style={styles.fabWrap}
      >
        <Pressable style={styles.fab} onPress={() => navigation.navigate('Chat')} accessibilityRole="button" accessibilityLabel="Open Bookora Sage, your AI tutor">
          <Ionicons name="chatbubble-ellipses" size={18} color="#fff" />
          <Text style={styles.fabText}>Sage</Text>
        </Pressable>
      </MotiView>
    </SafeAreaView>
  );
}

function IconButton({ icon, label, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}>
      <Ionicons name={icon} size={22} color={colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  scroll: { paddingBottom: 110 },
  inner: { width: '100%', alignSelf: 'center', paddingHorizontal: space.lg },

  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.lg, paddingBottom: space.md },
  topActions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  badge: {
    position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: colors.accentDeep, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },

  heroWrap: { marginTop: space.sm },
  hero: { borderRadius: radius.xl },
  heroWide: { height: 420, justifyContent: 'center' },
  heroNarrow: { height: 440, justifyContent: 'flex-end' },
  heroText: { padding: space.xl },
  heroTextWide: { maxWidth: 440, paddingLeft: 48 },
  heroTextNarrow: { paddingBottom: space.xl },
  heroTitleWide: { fontSize: 44, lineHeight: 46, letterSpacing: -1.4 },
  heroKicker: { color: '#E9C46A', fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 1 },
  heroTitle: { color: '#fff', fontSize: 26, lineHeight: 30, fontWeight: '900', letterSpacing: -0.8, marginTop: 6 },
  heroBody: { color: 'rgba(255,255,255,0.82)', fontSize: 15, lineHeight: 22, marginTop: 10, maxWidth: 340 },
  heroCta: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#fff',
    paddingHorizontal: 18, height: 44, borderRadius: radius.pill, marginTop: 18,
  },
  heroCtaHover: { backgroundColor: '#F1ECE3' },
  heroCtaText: { marginLeft: 6, fontWeight: '800', color: colors.ink, fontSize: 14 },

  search: {
    zIndex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.pill,
    paddingHorizontal: space.lg, height: 48, marginTop: space.xl, borderWidth: 1, borderColor: colors.line,
  },
  searchInput: { flex: 1, marginLeft: space.sm, fontSize: 15, color: colors.ink, outlineStyle: 'none' },

  pills: { paddingVertical: space.lg },
  pill: { paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, marginRight: space.sm, borderWidth: 1, borderColor: colors.line },
  pillText: { fontWeight: '700', color: colors.ink, fontSize: 13 },

  grid: { flexDirection: 'row', alignItems: 'flex-start', marginTop: space.xs },
  emptyBox: { alignItems: 'center', marginTop: 48 },
  empty: { ...type.body, textAlign: 'center', marginTop: space.md },

  fabWrap: { position: 'absolute', right: 20, bottom: 26 },
  fab: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.accentDeep, paddingHorizontal: 18, paddingVertical: 13,
    borderRadius: radius.pill, shadowColor: colors.accentDeep, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
  fabText: { color: '#fff', fontWeight: '800', marginLeft: 8, fontSize: 15 },
});
