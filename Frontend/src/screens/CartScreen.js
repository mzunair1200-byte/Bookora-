import React, { useContext, useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView, Pressable, useWindowDimensions } from 'react-native';
import { MotiView, AnimatePresence } from 'moti';
import { Easing } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { checkoutCart } from '../api/orders';
import Button from '../components/Button';
import BookCover from '../components/BookCover';
import { ScreenHeader, IconButton, EmptyState, Skeleton, Notice, useDelayed } from '../components/ui';
import { CartContext } from '../context/CartContext';
import { colors, radius, space, shadow, tabular, money, easeOut } from '../theme';

const MAX_PER_ITEM = 20; // keep in sync with the backend limit
const WIDE = 880;        // two columns (items | summary) from this width
const EASE_OUT = Easing.bezier(...easeOut);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function CartScreen({ navigation }) {
  const { cart, loading, refresh, setQuantity, remove, clear } = useContext(CartContext);
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const [busyId, setBusyId] = useState(null);     // book id of the line being updated
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState('');

  // Always show what the server has, e.g. after stock changed elsewhere
  useEffect(() => { refresh(); }, [refresh]);

  const hasItems = cart.items.length > 0;
  const showSkeleton = useDelayed(loading && !hasItems, 300);
  const blocked = cart.items.some((i) => i.stock < i.quantity); // can't check out until fixed

  // Run one cart action, locking just that line while it's in flight
  const run = async (bookId, action) => {
    setError('');
    setBusyId(bookId);
    try {
      await action();
    } catch (e) {
      setError(e.response?.data?.detail || "That didn't go through. Check your connection and try again.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckout = async () => {
    setError('');
    setCheckingOut(true);
    try {
      const order = await checkoutCart();
      clear();
      // Replace, so Back from the receipt goes Home instead of to an empty bag
      navigation.replace('OrderHistory', { placed: order?.id });
    } catch (e) {
      setError(e.response?.data?.detail || 'Checkout failed and nothing was charged. Please try again.');
      refresh(); // stock may have changed, so show the latest cart
      setCheckingOut(false);
    }
  };

  const summary = (
    <Summary cart={cart} wide={wide} blocked={blocked} error={error} checkingOut={checkingOut} onCheckout={handleCheckout} />
  );

  let body;
  if (showSkeleton) {
    body = <View style={styles.page}><SkeletonRows /></View>;
  } else if (loading && !hasItems) {
    body = null; // first 300ms of loading: show nothing rather than a flash
  } else if (!hasItems) {
    body = <EmptyBag onBrowse={() => navigation.navigate('Home')} error={error} />;
  } else {
    body = (
      <>
        <ScrollView contentContainerStyle={[styles.page, wide && styles.pageWide]}>
          <View style={wide ? styles.colItems : null}>
            {blocked && (
              <Notice style={{ marginBottom: space.md }}>
                Some books sold out while they were in your bag. Lower the quantity or remove them to check out.
              </Notice>
            )}
            <AnimatePresence initial={false}>
              {cart.items.map((item) => (
                <CartRow
                  key={item.id}
                  item={item}
                  busy={busyId === item.book_id}
                  onOpen={() => navigation.navigate('BookDetail', { id: item.book_id })}
                  onDec={() => run(item.book_id, () => setQuantity(item.book_id, item.quantity - 1))}
                  onInc={() => run(item.book_id, () => setQuantity(item.book_id, item.quantity + 1))}
                  onRemove={() => run(item.book_id, () => remove(item.book_id))}
                />
              ))}
            </AnimatePresence>
          </View>
          {wide && <View style={styles.colSummary}>{summary}</View>}
        </ScrollView>
        {!wide && summary}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Your bag"
        subtitle={hasItems ? plural(cart.item_count, 'book') : undefined}
        onBack={() => navigation.goBack()}
        maxWidth={1080}
      />
      {body}
    </SafeAreaView>
  );
}

/** One line in the bag: cover, title, stepper, line total. */
function CartRow({ item, busy, onOpen, onDec, onInc, onRemove }) {
  const short = item.stock < item.quantity;
  const maxQty = Math.min(item.stock, MAX_PER_ITEM);
  return (
    <MotiView
      from={{ opacity: 0, translateY: 8 }}
      animate={{ opacity: busy ? 0.6 : 1, translateY: 0 }}
      exit={{ opacity: 0, translateX: -16 }}
      exitTransition={{ type: 'timing', duration: 180, easing: EASE_OUT }}
      transition={{ type: 'timing', duration: 240, easing: EASE_OUT }}
      style={[styles.row, shadow.card]}
    >
      <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`Open ${item.title}`} style={styles.thumb}>
        <BookCover book={item} width={72} compact />
      </Pressable>

      <View style={styles.rowBody}>
        <View style={styles.rowTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.itemAuthor} numberOfLines={1}>{item.author}</Text>
          </View>
          <Text style={[styles.lineTotal, tabular]}>{money(item.price * item.quantity)}</Text>
        </View>

        {short && (
          <Text style={styles.stockWarn}>{item.stock === 0 ? 'Sold out' : `Only ${item.stock} left`}</Text>
        )}

        <View style={styles.rowBottom}>
          <View style={styles.stepper}>
            <IconButton
              icon="remove" size={18} tone="ghost"
              label={`Decrease quantity of ${item.title}`}
              disabled={busy || item.quantity <= 1}
              onPress={onDec}
            />
            <Text style={[styles.qty, tabular]} accessibilityLabel={`Quantity ${item.quantity}`}>{item.quantity}</Text>
            <IconButton
              icon="add" size={18} tone="ghost"
              label={`Increase quantity of ${item.title}`}
              disabled={busy || item.quantity >= maxQty}
              onPress={onInc}
            />
          </View>
          {/* Unit price only adds information when there's more than one copy */}
          <Text style={[styles.unit, tabular]} numberOfLines={1}>{item.quantity > 1 ? `${money(item.price)} each` : ''}</Text>
          <IconButton icon="trash-outline" size={18} tone="ghost" label={`Remove ${item.title}`} disabled={busy} onPress={onRemove} />
        </View>
      </View>
    </MotiView>
  );
}

/** Totals + checkout. A card beside the list on wide screens, a bottom bar on phones. */
function Summary({ cart, wide, blocked, error, checkingOut, onCheckout }) {
  const button = (
    <Button
      title={blocked ? 'Fix your bag to check out' : 'Check out'}
      onPress={onCheckout}
      loading={checkingOut}
      disabled={blocked}
      icon={blocked ? null : <Ionicons name="lock-closed" size={15} color="#fff" />}
    />
  );
  const err = !!error && <Notice style={{ marginBottom: space.md }}>{error}</Notice>;

  if (!wide) {
    return (
      <View style={styles.bar}>
        {err}
        <View style={styles.barRow}>
          <View>
            <Text style={styles.barLabel}>Total · {plural(cart.item_count, 'book')}</Text>
            <Text style={[styles.barTotal, tabular]}>{money(cart.total_price)}</Text>
          </View>
          <View style={{ flex: 1, marginLeft: space.lg }}>{button}</View>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.summary, shadow.card]}>
      <Text style={styles.summaryTitle}>Summary</Text>
      <Line label={`Subtotal (${plural(cart.item_count, 'book')})`} value={money(cart.total_price)} />
      <Line label="Delivery" value="Free" />
      <View style={styles.divider} />
      <Line label="Total" value={money(cart.total_price)} strong />
      <View style={{ height: space.xl }} />
      {err}
      {button}
      <Text style={styles.fine}>Stock is reserved when you check out.</Text>
    </View>
  );
}

function Line({ label, value, strong }) {
  return (
    <View style={styles.line}>
      <Text style={strong ? styles.lineLabelStrong : styles.lineLabel}>{label}</Text>
      <Text style={[strong ? styles.lineValueStrong : styles.lineValue, tabular]}>{value}</Text>
    </View>
  );
}

/** Empty bag: says what goes here and offers the one way to fill it. */
function EmptyBag({ onBrowse, error }) {
  return (
    <EmptyState
      art={
        <View style={styles.emptyArt}>
          {['#2F5D50', '#E9C46A', '#E4572E'].map((c, i) => (
            <View
              key={c}
              style={[styles.emptyBook, {
                backgroundColor: c,
                transform: [{ rotate: `${(i - 1) * 9}deg` }],
                zIndex: i === 1 ? 2 : 1,
                marginLeft: i ? -18 : 0,
              }]}
            />
          ))}
        </View>
      }
      title="Your bag is empty"
      body={error || 'Books you add show up here, ready to check out in one tap.'}
      action={<Button title="Browse books" onPress={onBrowse} style={{ minWidth: 220 }} />}
    />
  );
}

function SkeletonRows() {
  return [0, 1, 2].map((i) => (
    <View key={i} style={[styles.row, { gap: space.lg }]}>
      <Skeleton width={72} height={108} radius={8} />
      <View style={{ flex: 1, gap: 10, paddingTop: 4 }}>
        <Skeleton width="70%" height={16} />
        <Skeleton width="40%" height={12} />
        <Skeleton width={132} height={36} radius={18} style={{ marginTop: 18 }} />
      </View>
    </View>
  ));
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  page: { padding: space.lg, paddingBottom: space.xxl, width: '100%', maxWidth: 1080, alignSelf: 'center' },
  pageWide: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xl, paddingHorizontal: space.xl },
  colItems: { flex: 1 },
  colSummary: { width: 340 },

  row: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: radius.md, padding: space.md, marginBottom: space.md },
  thumb: { borderRadius: 8, overflow: 'hidden', alignSelf: 'flex-start' },
  rowBody: { flex: 1, marginLeft: space.lg },
  rowTop: { flexDirection: 'row', gap: space.md },
  itemTitle: { fontSize: 16, lineHeight: 21, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  itemAuthor: { fontSize: 13, color: colors.inkSoft, marginTop: 3 },
  lineTotal: { fontSize: 16, fontWeight: '800', color: colors.ink },
  stockWarn: { marginTop: 6, color: colors.warning, fontSize: 13, fontWeight: '700' },
  rowBottom: { flexDirection: 'row', alignItems: 'center', marginTop: 'auto', paddingTop: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.paper, borderRadius: radius.pill },
  qty: { minWidth: 24, textAlign: 'center', fontSize: 16, fontWeight: '800', color: colors.ink },
  unit: { flex: 1, textAlign: 'right', marginRight: space.xs, color: colors.inkSoft, fontSize: 13 },

  bar: { backgroundColor: colors.card, paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, borderTopWidth: 1, borderTopColor: colors.line },
  barRow: { flexDirection: 'row', alignItems: 'center' },
  barLabel: { fontSize: 13, color: colors.inkSoft },
  barTotal: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },

  summary: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.xl },
  summaryTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: space.lg },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: space.sm },
  lineLabel: { fontSize: 15, color: colors.inkSoft },
  lineValue: { fontSize: 15, color: colors.ink, fontWeight: '600' },
  lineLabelStrong: { fontSize: 16, color: colors.ink, fontWeight: '800' },
  lineValueStrong: { fontSize: 24, color: colors.ink, fontWeight: '800', letterSpacing: -0.5 },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: space.md },
  fine: { fontSize: 12, color: colors.inkMuted, textAlign: 'center', marginTop: space.md },

  emptyArt: { flexDirection: 'row', alignItems: 'flex-end', height: 96, marginBottom: space.xl },
  emptyBook: { width: 52, height: 78, borderRadius: 6 },
});
