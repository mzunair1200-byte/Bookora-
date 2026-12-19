import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { MotiView } from 'moti';
import { MotiPressable } from 'moti/interactions';
import { Ionicons } from '@expo/vector-icons';
import BookCover from './BookCover';
import { colors, radius, shadow, spring } from '../theme';

/**
 * A Pinterest-style "pin": cover first, minimal text under it, quick action on the image.
 * Cards fade/slide in with a small stagger based on their position in the grid.
 */
export default function BookCard({ book, width, index = 0, onPress, onQuickAdd }) {
  const [state, setState] = useState('idle'); // idle | adding | added
  const outOfStock = book.stock <= 0;

  const quickAdd = async () => {
    if (state !== 'idle' || outOfStock) return;
    setState('adding');
    try {
      await onQuickAdd?.(book);
      setState('added');
      setTimeout(() => setState('idle'), 1400);
    } catch {
      setState('idle');
    }
  };

  return (
    <MotiView
      from={{ opacity: 0, translateY: 18 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ ...spring, delay: Math.min(index, 12) * 55 }}
      style={{ width, marginBottom: 18 }}
    >
      <MotiPressable
        onPress={onPress}
        animate={({ pressed, hovered }) => {
          'worklet';
          return { scale: pressed ? 0.97 : hovered ? 1.015 : 1 };
        }}
        transition={spring}
        accessibilityRole="button"
        accessibilityLabel={`${book.title} by ${book.author}`}
      >
        <View style={[styles.coverWrap, shadow.card]}>
          <BookCover book={book} width={width} compact />
          {outOfStock && (
            <View style={styles.soldOut}><Text style={styles.soldOutText}>Sold out</Text></View>
          )}
        </View>
      </MotiPressable>

      {/* Quick add: a round "save" button on the pin, like Pinterest's Save */}
      {!outOfStock && (
        <Pressable
          onPress={quickAdd}
          style={styles.quickAdd}
          accessibilityRole="button"
          accessibilityLabel={`Add ${book.title} to cart`}
        >
          <MotiView
            animate={{ scale: state === 'added' ? 1.12 : 1, backgroundColor: state === 'added' ? colors.success : colors.card }}
            transition={spring}
            style={styles.quickAddInner}
          >
            <Ionicons
              name={state === 'added' ? 'checkmark' : 'add'}
              size={20}
              color={state === 'added' ? '#fff' : colors.ink}
            />
          </MotiView>
        </Pressable>
      )}

      {/* The cover already shows title + author, so the pin keeps just the essentials below it */}
      <View style={styles.metaRow}>
        <Text style={styles.category} numberOfLines={1}>{book.category}</Text>
        <Text style={styles.price}>${Number(book.price).toFixed(2)}</Text>
      </View>
    </MotiView>
  );
}

const styles = StyleSheet.create({
  coverWrap: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.card },
  soldOut: {
    position: 'absolute', left: 10, top: 10, backgroundColor: 'rgba(27,26,23,0.78)',
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill,
  },
  soldOutText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  quickAdd: { position: 'absolute', right: 10, top: 10 },
  quickAddInner: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 9, paddingHorizontal: 2 },
  category: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.inkMuted, marginRight: 8 },
  price: { fontSize: 13, fontWeight: '800', color: colors.ink },
});
