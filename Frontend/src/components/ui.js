// Small shared building blocks for the inner screens (cart, orders, chat).
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { MotiView } from 'moti';
import { Easing } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, space, easeOut } from '../theme';

const EASE_OUT = Easing.bezier(...easeOut);

/** Round 44pt icon button (the minimum comfortable touch target). Scales to 0.97 on press. */
export function IconButton({ icon, label, onPress, disabled, tone = 'plain', size = 20, style }) {
  const look = TONES[tone] || TONES.plain;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed, hovered }) => [
        styles.iconBtn, look.btn,
        hovered && !disabled && look.hover,
        { transform: [{ scale: pressed ? 0.97 : 1 }], opacity: disabled ? 0.38 : 1 },
        Platform.OS === 'web' && styles.webTransition,
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={look.icon} />
    </Pressable>
  );
}

const TONES = {
  plain: { btn: { backgroundColor: colors.card }, hover: { backgroundColor: '#EFEBE4' }, icon: colors.ink },
  ghost: { btn: { backgroundColor: 'transparent' }, hover: { backgroundColor: '#EFEBE4' }, icon: colors.inkSoft },
  ink: { btn: { backgroundColor: colors.ink }, hover: { backgroundColor: '#34322D' }, icon: '#fff' },
};

/** Screen title bar: back button, title (+ optional subtitle), optional right slot.
 *  Pass `maxWidth` to line it up with a centred content column on wide screens. */
export function ScreenHeader({ title, subtitle, onBack, right, children, maxWidth }) {
  return (
    <View style={[styles.header, maxWidth && { width: '100%', maxWidth, alignSelf: 'center' }]}>
      {onBack ? <IconButton icon="chevron-back" label="Back" onPress={onBack} size={22} /> : <View style={styles.side} />}
      <View style={styles.headerMid}>
        {children || (
          <>
            <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
            {!!subtitle && <Text style={styles.headerSub} numberOfLines={1}>{subtitle}</Text>}
          </>
        )}
      </View>
      {right || <View style={styles.side} />}
    </View>
  );
}

/** Empty / error state: says what's missing and offers the one action that fixes it. */
export function EmptyState({ icon, art, title, body, action, style }) {
  return (
    <MotiView
      from={{ opacity: 0, translateY: 8 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', duration: 260, easing: EASE_OUT }}
      style={[styles.empty, style]}
    >
      {art || (
        <View style={styles.emptyIcon}><Ionicons name={icon} size={28} color={colors.ink} /></View>
      )}
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!body && <Text style={styles.emptyBody}>{body}</Text>}
      {action && <View style={{ marginTop: space.xl, alignSelf: 'stretch', alignItems: 'center' }}>{action}</View>}
    </MotiView>
  );
}

/** True only once `on` has stayed true for `ms`: avoids flashing a skeleton on fast loads. */
export function useDelayed(on, ms = 300) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) { setLate(false); return undefined; }
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return late;
}

/** A calm, slow shimmer block, the size of the content it stands in for. */
export function Skeleton({ width, height, radius: r = 10, style }) {
  return (
    <MotiView
      from={{ opacity: 0.55 }}
      animate={{ opacity: 1 }}
      transition={{ type: 'timing', duration: 900, loop: true, repeatReverse: true }}
      style={[{ width, height, borderRadius: r, backgroundColor: '#E9E4DB' }, style]}
    />
  );
}

/** Inline notice for errors/warnings, shown right where the problem is. */
export function Notice({ tone = 'warning', icon = 'alert-circle', children, action, style }) {
  const fg = tone === 'success' ? colors.success : colors.warning;
  const bg = tone === 'success' ? colors.successSoft : colors.warningSoft;
  return (
    <View style={[styles.notice, { backgroundColor: bg }, style]} accessibilityRole="alert">
      <Ionicons name={icon} size={18} color={fg} style={{ marginTop: 1 }} />
      <Text style={[styles.noticeText, { color: fg }]}>{children}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  webTransition: { transitionProperty: 'background-color, transform', transitionDuration: '150ms', transitionTimingFunction: 'ease-out' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, gap: space.md },
  side: { width: 44 },
  headerMid: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  headerSub: { fontSize: 13, color: colors.inkSoft, marginTop: 1 },
  empty: { alignItems: 'center', paddingHorizontal: space.xxl, paddingVertical: 48 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: colors.ink, letterSpacing: -0.3, textAlign: 'center' },
  emptyBody: { fontSize: 15, lineHeight: 22, color: colors.inkSoft, textAlign: 'center', marginTop: 6, maxWidth: 320 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: space.md, borderRadius: radius.sm },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
});
