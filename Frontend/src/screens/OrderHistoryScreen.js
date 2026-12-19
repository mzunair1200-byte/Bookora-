import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, FlatList, Pressable, RefreshControl, Platform } from 'react-native';
import { MotiView } from 'moti';
import { Easing } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { getOrderHistory } from '../api/orders';
import Button from '../components/Button';
import BookCover from '../components/BookCover';
import { ScreenHeader, EmptyState, Skeleton, useDelayed } from '../components/ui';
import { colors, radius, space, shadow, tabular, money, easeOut } from '../theme';

const EASE_OUT = Easing.bezier(...easeOut);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const copies = (order) => order.items.reduce((n, i) => n + i.quantity, 0);

export default function OrderHistoryScreen({ navigation, route }) {
  const placedId = route.params?.placed; // set by checkout: celebrate that order
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(() => new Set(placedId ? [placedId] : []));
  const showSkeleton = useDelayed(status === 'loading', 300);

  const load = useCallback(async () => {
    try {
      setOrders(await getOrderHistory());
      setStatus('ready');
    } catch {
      setStatus((s) => (s === 'ready' ? s : 'error')); // keep showing old data on a failed refresh
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggle = (id) => setOpen((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const placed = placedId ? orders.find((o) => o.id === placedId) : null;
  const goHome = () => navigation.navigate('Home');

  let body;
  if (status === 'loading') {
    body = showSkeleton ? <View style={styles.list}>{[0, 1, 2].map((i) => <SkeletonCard key={i} />)}</View> : null;
  } else if (status === 'error') {
    body = (
      <EmptyState
        icon="cloud-offline-outline"
        title="Couldn't load your orders"
        body="Check your connection, then try again. Your orders are safe."
        action={<Button title="Try again" type="secondary" onPress={() => { setStatus('loading'); load(); }} style={{ minWidth: 200 }} />}
      />
    );
  } else {
    body = (
      <FlatList
        data={orders}
        keyExtractor={(o) => String(o.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.ink} />}
        ListHeaderComponent={placed ? <PlacedHero order={placed} onContinue={goHome} /> : null}
        renderItem={({ item, index }) => (
          <OrderCard
            order={item}
            index={index}
            isOpen={open.has(item.id)}
            isNew={item.id === placedId}
            onToggle={() => toggle(item.id)}
            onOpenBook={(id) => navigation.navigate('BookDetail', { id })}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="receipt-outline"
            title="No orders yet"
            body="Books you buy show up here with their receipts, so you can find them again."
            action={<Button title="Browse books" onPress={goHome} style={{ minWidth: 220 }} />}
          />
        }
      />
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Orders"
        subtitle={status === 'ready' && orders.length ? plural(orders.length, 'order') : undefined}
        onBack={() => (navigation.canGoBack() ? navigation.goBack() : goHome())}
        maxWidth={760}
      />
      {body}
    </SafeAreaView>
  );
}

/**
 * The end of the purchase flow, so it gets the one choreographed moment in the app:
 * the order's covers fan out of a stack and a check lands. Rare (once per order), so up to ~1s total.
 */
function PlacedHero({ order, onContinue }) {
  const books = order.items.map((i) => i.book).filter(Boolean).slice(0, 3);
  const n = books.length;
  return (
    <MotiView
      from={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'timing', duration: 300, easing: EASE_OUT }}
      style={styles.hero}
      accessibilityRole="alert"
      accessibilityLabel={`Order ${order.id} placed`}
    >
      <View style={styles.fan}>
        {books.map((b, i) => {
          const offset = i - (n - 1) / 2; // -1, 0, 1
          return (
            <MotiView
              key={b.id}
              from={{ rotate: '0deg', translateX: 0, translateY: 6 }}
              animate={{ rotate: `${offset * 10}deg`, translateX: offset * (n === 2 ? 64 : 50), translateY: Math.abs(offset) * 8 }}
              transition={{ type: 'spring', damping: 16, stiffness: 150, delay: 180 }}
              style={[styles.fanBook, { zIndex: i === Math.floor(n / 2) ? 3 : 1 }]}
            >
              <BookCover book={b} width={74} compact />
            </MotiView>
          );
        })}
        <MotiView
          from={{ scale: 0.3, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', damping: 14, stiffness: 220, delay: 520 }}
          style={styles.check}
        >
          <Ionicons name="checkmark" size={22} color="#fff" />
        </MotiView>
      </View>

      <Text style={styles.heroKicker}>ORDER #{order.id} PLACED</Text>
      <Text style={styles.heroTitle}>Thanks for your order.</Text>
      <Text style={styles.heroBody}>
        <Text style={tabular}>{plural(copies(order), 'book')} · {money(order.total_price)}</Text>. Your receipt is saved below,
        and the tutor is ready when you start reading.
      </Text>
      <View style={styles.heroActions}>
        <Button title="Keep browsing" type="accent" onPress={onContinue} style={{ flex: 1 }} />
      </View>
    </MotiView>
  );
}

/** One past order: summary row (covers, count, total) that expands into its receipt. */
function OrderCard({ order, index, isOpen, isNew, onToggle, onOpenBook }) {
  const thumbs = order.items.filter((i) => i.book).slice(0, 4);
  const extra = order.items.length - thumbs.length;
  return (
    <MotiView
      from={{ opacity: 0, translateY: 10 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 260, easing: EASE_OUT, delay: Math.min(index, 6) * 40 }}
      style={[styles.card, shadow.card, isNew && styles.cardNew]}
    >
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        accessibilityLabel={`Order ${order.id}, ${money(order.total_price)}, ${isOpen ? 'hide' : 'show'} receipt`}
        style={({ pressed, hovered }) => [styles.cardHead, (pressed || hovered) && styles.cardHeadActive, Platform.OS === 'web' && styles.bgTransition]}
      >
        <View style={styles.headTop}>
          <Text style={styles.orderNo}>#{order.id}</Text>
          <Text style={styles.date}>{fmtDate(order.created_at)}</Text>
          <View style={{ flex: 1 }} />
          <StatusPill status={order.status} />
        </View>

        <View style={styles.headMain}>
          <View style={styles.stack}>
            {thumbs.map((i, k) => (
              <View key={i.id} style={[styles.stackItem, { marginLeft: k ? -16 : 0, zIndex: 10 - k }]}>
                <BookCover book={i.book} width={44} compact />
              </View>
            ))}
            {extra > 0 && <View style={styles.more}><Text style={[styles.moreText, tabular]}>+{extra}</Text></View>}
          </View>
          <View style={{ flex: 1, marginLeft: space.md }}>
            <Text style={styles.count}>{plural(copies(order), 'book')}</Text>
            <Text style={styles.firstTitle} numberOfLines={1}>
              {order.items[0]?.book?.title || 'Removed book'}{order.items.length > 1 ? ` and ${order.items.length - 1} more` : ''}
            </Text>
          </View>
          <Text style={[styles.total, tabular]}>{money(order.total_price)}</Text>
          <MotiView animate={{ rotate: isOpen ? '180deg' : '0deg' }} transition={{ type: 'timing', duration: 200, easing: EASE_OUT }}>
            <Ionicons name="chevron-down" size={18} color={colors.inkMuted} />
          </MotiView>
        </View>
      </Pressable>

      {isOpen && (
        <MotiView
          from={{ opacity: 0, translateY: -6 }}
          animate={{ opacity: 1, translateY: 0 }}
          transition={{ type: 'timing', duration: 220, easing: EASE_OUT }}
          style={styles.receipt}
        >
          {order.items.map((i) => (
            <Pressable
              key={i.id}
              disabled={!i.book}
              onPress={() => onOpenBook(i.book_id)}
              accessibilityRole="link"
              accessibilityLabel={`Open ${i.book?.title || 'book'}`}
              style={({ hovered }) => [styles.line, hovered && styles.lineHover]}
            >
              <Text style={styles.lineTitle} numberOfLines={1}>{i.book?.title || 'Removed book'}</Text>
              <Text style={[styles.lineQty, tabular]}>{i.quantity} × {money(i.price)}</Text>
              <Text style={[styles.lineSum, tabular]}>{money(i.quantity * i.price)}</Text>
            </Pressable>
          ))}
          <View style={styles.receiptTotal}>
            <Text style={styles.receiptLabel}>Paid</Text>
            <Text style={[styles.receiptValue, tabular]}>{money(order.total_price)}</Text>
          </View>
        </MotiView>
      )}
    </MotiView>
  );
}

function StatusPill({ status }) {
  const done = status === 'completed';
  return (
    <View style={[styles.pill, { backgroundColor: done ? colors.successSoft : colors.warningSoft }]}>
      <View style={[styles.pillDot, { backgroundColor: done ? colors.success : colors.warning }]} />
      <Text style={[styles.pillText, { color: done ? colors.success : colors.warning }]}>
        {done ? 'Completed' : status.charAt(0).toUpperCase() + status.slice(1)}
      </Text>
    </View>
  );
}

function SkeletonCard() {
  return (
    <View style={[styles.card, { padding: space.lg, gap: space.md }]}>
      <Skeleton width={140} height={14} />
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <Skeleton width={76} height={66} radius={6} />
        <View style={{ flex: 1, gap: 8 }}>
          <Skeleton width="50%" height={14} />
          <Skeleton width="80%" height={12} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  list: { padding: space.lg, paddingBottom: 48, width: '100%', maxWidth: 760, alignSelf: 'center', flexGrow: 1 },

  hero: { backgroundColor: colors.ink, borderRadius: radius.xl, padding: space.xl, paddingTop: space.xxl, marginBottom: space.xl, alignItems: 'center' },
  fan: { height: 130, width: 240, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  fanBook: { position: 'absolute', borderRadius: 6, overflow: 'hidden' },
  check: {
    position: 'absolute', bottom: -10, right: 40, zIndex: 5, width: 40, height: 40, borderRadius: 20,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.ink,
  },
  heroKicker: { color: '#E9C46A', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  heroTitle: { color: '#fff', fontSize: 24, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5, textAlign: 'center', marginTop: 8 },
  heroBody: { color: '#C9C4BA', fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 8, maxWidth: 380 },
  heroActions: { flexDirection: 'row', alignSelf: 'stretch', marginTop: space.xl },

  card: { backgroundColor: colors.card, borderRadius: radius.md, marginBottom: space.md, overflow: 'hidden' },
  cardNew: { borderWidth: 2, borderColor: colors.accent },
  cardHead: { padding: space.lg },
  cardHeadActive: { backgroundColor: '#FBF9F6' },
  bgTransition: { transitionProperty: 'background-color', transitionDuration: '150ms', transitionTimingFunction: 'ease' },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  orderNo: { fontSize: 15, fontWeight: '800', color: colors.ink },
  date: { fontSize: 13, color: colors.inkSoft },
  headMain: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderRadius: 5, overflow: 'hidden', borderWidth: 2, borderColor: colors.card },
  more: { marginLeft: -10, height: 28, minWidth: 28, paddingHorizontal: 6, borderRadius: 14, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.card },
  moreText: { fontSize: 12, fontWeight: '800', color: colors.ink },
  count: { fontSize: 15, fontWeight: '700', color: colors.ink },
  firstTitle: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
  total: { fontSize: 17, fontWeight: '800', color: colors.ink, marginRight: 4 },

  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, height: 26, borderRadius: 13 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 12, fontWeight: '800' },

  receipt: { borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: space.lg, paddingVertical: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: space.md, borderRadius: 8, paddingHorizontal: 6, marginHorizontal: -6 },
  lineHover: { backgroundColor: colors.paper },
  lineTitle: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '600' },
  lineQty: { fontSize: 13, color: colors.inkSoft },
  lineSum: { fontSize: 14, color: colors.ink, fontWeight: '700', minWidth: 64, textAlign: 'right' },
  receiptTotal: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.line, borderStyle: 'dashed', marginTop: space.sm, paddingTop: space.md, paddingBottom: space.sm },
  receiptLabel: { fontSize: 14, fontWeight: '800', color: colors.ink },
  receiptValue: { fontSize: 16, fontWeight: '800', color: colors.ink },
});
