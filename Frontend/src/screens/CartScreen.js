import React, { useContext, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, FlatList, TouchableOpacity, ActivityIndicator,
} from 'react-native';
import { checkoutCart } from '../api/orders';
import Button from '../components/Button';
import { CartContext } from '../context/CartContext';

const MAX_PER_ITEM = 20; // keep in sync with the backend limit
const money = (n) => `$${Number(n).toFixed(2)}`;

export default function CartScreen({ navigation }) {
  const { cart, loading, refresh, setQuantity, remove, clear } = useContext(CartContext);
  const [busyId, setBusyId] = useState(null);     // book id of the line being updated
  const [checkingOut, setCheckingOut] = useState(false);
  const [error, setError] = useState('');

  // Always show what the server has, e.g. after stock changed elsewhere
  useEffect(() => { refresh(); }, [refresh]);

  // Run one cart action, locking just that line while it's in flight
  const run = async (bookId, action) => {
    setError('');
    setBusyId(bookId);
    try {
      await action();
    } catch (e) {
      setError(e.response?.data?.detail || 'Something went wrong. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckout = async () => {
    setError('');
    setCheckingOut(true);
    try {
      await checkoutCart();
      clear();
      navigation.navigate('OrderHistory');
    } catch (e) {
      setError(e.response?.data?.detail || 'Checkout failed');
      refresh(); // stock may have changed, so show the latest cart
    } finally {
      setCheckingOut(false);
    }
  };

  const renderItem = ({ item }) => {
    const busy = busyId === item.book_id;
    const outOfStock = item.stock < item.quantity;
    const maxQty = Math.min(item.stock, MAX_PER_ITEM);
    return (
      <View style={[styles.card, busy && styles.cardBusy]}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
            <Text style={styles.itemAuthor}>{item.author}</Text>
          </View>
          <Text style={styles.lineTotal}>{money(item.price * item.quantity)}</Text>
        </View>

        {outOfStock && (
          <Text style={styles.stockWarn}>
            {item.stock === 0 ? 'Out of stock' : `Only ${item.stock} left`}. Lower the quantity or remove it.
          </Text>
        )}

        <View style={styles.cardBottom}>
          <View style={styles.stepper}>
            <TouchableOpacity
              style={[styles.stepBtn, item.quantity <= 1 && styles.stepDisabled]}
              disabled={busy || item.quantity <= 1}
              onPress={() => run(item.book_id, () => setQuantity(item.book_id, item.quantity - 1))}
              accessibilityLabel={`Decrease quantity of ${item.title}`}
            >
              <Text style={styles.stepText}>−</Text>
            </TouchableOpacity>
            <Text style={styles.qty}>{item.quantity}</Text>
            <TouchableOpacity
              style={[styles.stepBtn, item.quantity >= maxQty && styles.stepDisabled]}
              disabled={busy || item.quantity >= maxQty}
              onPress={() => run(item.book_id, () => setQuantity(item.book_id, item.quantity + 1))}
              accessibilityLabel={`Increase quantity of ${item.title}`}
            >
              <Text style={styles.stepText}>+</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.unitPrice}>{money(item.price)} each</Text>

          <TouchableOpacity
            disabled={busy}
            onPress={() => run(item.book_id, () => remove(item.book_id))}
            accessibilityLabel={`Remove ${item.title}`}
          >
            <Text style={styles.removeText}>Remove</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const hasItems = cart.items.length > 0;
  const blocked = cart.items.some((i) => i.stock < i.quantity); // can't check out until fixed

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Your Cart</Text>
        <View style={{ width: 72 }} />
      </View>

      {loading && !hasItems ? (
        <ActivityIndicator size="large" color="#4f46e5" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={cart.items}
          keyExtractor={(i) => String(i.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>Your cart is empty</Text>
              <Text style={styles.emptySub}>Find something good to read.</Text>
              <Button title="Browse books" onPress={() => navigation.navigate('Home')} style={{ marginTop: 20 }} />
            </View>
          }
        />
      )}

      {hasItems && (
        <View style={styles.footer}>
          {!!error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total ({cart.item_count} {cart.item_count === 1 ? 'item' : 'items'})</Text>
            <Text style={styles.totalValue}>{money(cart.total_price)}</Text>
          </View>
          <Button
            title={blocked ? 'Fix stock issues to continue' : 'Proceed to Checkout'}
            onPress={blocked ? () => {} : handleCheckout}
            loading={checkingOut}
          />
        </View>
      )}
      {!hasItems && !!error && <Text style={[styles.error, { padding: 24 }]}>{error}</Text>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9fafb' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 24, paddingBottom: 8 },
  back: { color: '#4f46e5', fontWeight: '600', fontSize: 16, width: 72 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1f2937' },
  list: { padding: 16, paddingBottom: 24, flexGrow: 1 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  cardBusy: { opacity: 0.55 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  itemTitle: { fontSize: 16, fontWeight: '700', color: '#1f2937', paddingRight: 12 },
  itemAuthor: { fontSize: 13, color: '#6b7280', marginTop: 2 },
  lineTotal: { fontSize: 16, fontWeight: '700', color: '#1f2937' },
  stockWarn: { marginTop: 10, color: '#b91c1c', fontSize: 13 },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#eef2ff', alignItems: 'center', justifyContent: 'center' },
  stepDisabled: { opacity: 0.35 },
  stepText: { fontSize: 20, color: '#4f46e5', fontWeight: '700', lineHeight: 22 },
  qty: { minWidth: 36, textAlign: 'center', fontSize: 16, fontWeight: '600', color: '#1f2937' },
  unitPrice: { color: '#6b7280', fontSize: 13 },
  removeText: { color: '#dc2626', fontWeight: '600' },
  emptyBox: { alignItems: 'center', marginTop: 60 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#1f2937' },
  emptySub: { color: '#6b7280', marginTop: 4 },
  footer: { padding: 20, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e5e7eb' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  totalLabel: { fontSize: 15, color: '#6b7280' },
  totalValue: { fontSize: 22, fontWeight: 'bold', color: '#1f2937' },
  error: { color: '#b91c1c', marginBottom: 10, fontSize: 14 },
});
