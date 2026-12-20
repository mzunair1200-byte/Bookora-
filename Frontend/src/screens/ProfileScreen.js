import React, { useContext, useEffect, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView, Pressable } from 'react-native';
import { MotiView } from 'moti';
import { Ionicons } from '@expo/vector-icons';
import { errorText } from '../api/admin';
import { getOrderHistory } from '../api/orders';
import Button from '../components/Button';
import Input from '../components/Input';
import { ScreenHeader, Notice } from '../components/ui';
import { AuthContext } from '../context/AuthContext';
import { colors, radius, space, shadow, spring, tabular, money } from '../theme';
import Copyright from '../components/Copyright';

const initials = (user) => (user.full_name || user.email)
  .trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

/** Each block arrives a beat after the one above it. */
const Enter = ({ step, style, children }) => (
  <MotiView
    from={{ opacity: 0, translateY: 18 }}
    animate={{ opacity: 1, translateY: 0 }}
    transition={{ ...spring, delay: 80 + step * 90 }}
    style={style}
  >
    {children}
  </MotiView>
);

/** Counts from 0 up to `value` once it's known. */
function useCountUp(value, ms = 800) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value == null) return undefined;
    let frame;
    const start = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / ms);
      setShown(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return shown;
}

function Stat({ label, value, format = (n) => String(Math.round(n)) }) {
  const shown = useCountUp(value);
  return (
    <View style={[styles.stat, shadow.card]} accessible accessibilityLabel={`${label}: ${value == null ? 'not loaded' : format(value)}`}>
      <Text style={[styles.statValue, tabular]}>{value == null ? '–' : format(shown)}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Row({ icon, label, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }) => [styles.row, (pressed || hovered) && styles.rowActive]}
    >
      <Ionicons name={icon} size={20} color={colors.ink} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
    </Pressable>
  );
}

export default function ProfileScreen({ navigation }) {
  const { user, updateProfile, logout } = useContext(AuthContext);
  const [name, setName] = useState(user.full_name || '');
  const [email, setEmail] = useState(user.email);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { tone, text }
  const [orders, setOrders] = useState(null);

  useEffect(() => {
    // The numbers are a bonus: the rest of the profile works without them
    getOrderHistory().then(setOrders).catch(() => {});
  }, []);

  const changed = name.trim() !== (user.full_name || '') || email.trim() !== user.email;

  const save = async () => {
    // The API ignores a blank name, so say so here instead of pretending it saved
    if (!name.trim() || !email.trim()) {
      setNotice({ tone: 'warning', text: 'Name and email can’t be empty.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateProfile({ full_name: name.trim(), email: email.trim() });
      setName(saved.full_name || '');
      setEmail(saved.email);
      setNotice({ tone: 'success', text: 'Saved. Use this email the next time you sign in.' });
    } catch (e) {
      setNotice({ tone: 'warning', text: errorText(e, 'Couldn’t save. Check your connection and try again.') });
    } finally {
      setSaving(false);
    }
  };

  const books = orders && orders.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0);
  const spent = orders && orders.reduce((n, o) => n + o.total_price, 0);

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader title="Profile" onBack={() => (navigation.canGoBack() ? navigation.goBack() : navigation.popTo('Home'))} maxWidth={640} />
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Enter step={0} style={styles.hero}>
          <MotiView
            from={{ scale: 0.4, rotate: '-20deg' }}
            animate={{ scale: 1, rotate: '0deg' }}
            transition={{ type: 'spring', damping: 11, stiffness: 160, delay: 180 }}
            style={styles.avatar}
          >
            <Text style={styles.initials}>{initials(user)}</Text>
          </MotiView>
          <Text style={styles.name}>{user.full_name || 'Reader'}</Text>
          <Text style={styles.email}>{user.email}</Text>
          {user.is_admin && <Text style={styles.badge}>{user.is_developer ? 'Developer' : 'Admin'}</Text>}
        </Enter>

        <Enter step={1} style={styles.stats}>
          <Stat label="Orders" value={orders && orders.length} />
          <Stat label="Books bought" value={books} />
          <Stat label="Spent" value={spent} format={money} />
        </Enter>

        <Enter step={2} style={[styles.card, shadow.card]}>
          <Text style={styles.cardTitle} accessibilityRole="header">Your details</Text>
          <Input label="Full name" icon="person-outline" value={name} onChangeText={setName} autoComplete="name" />
          <Input
            label="Email" icon="mail-outline" value={email} onChangeText={setEmail}
            autoCapitalize="none" keyboardType="email-address" autoComplete="email"
          />
          {notice && <Notice tone={notice.tone} icon={notice.tone === 'success' ? 'checkmark-circle' : 'alert-circle'} style={{ marginBottom: space.md }}>{notice.text}</Notice>}
          <Button title="Save changes" onPress={save} loading={saving} disabled={!changed} />
        </Enter>

        <Enter step={3} style={[styles.card, styles.links, shadow.card]}>
          <Row icon="receipt-outline" label="Order history" onPress={() => navigation.navigate('OrderHistory')} />
          <Row icon="bag-handle-outline" label="Your bag" onPress={() => navigation.navigate('Cart')} />
          <Row icon="sparkles-outline" label="Bookora Sage" onPress={() => navigation.navigate('Chat')} />
          {user.is_admin && <Row icon="shield-checkmark-outline" label="Admin dashboard" onPress={() => navigation.navigate('AdminDashboard')} />}
        </Enter>

        <Enter step={4}>
          <Button title="Log out" type="secondary" onPress={logout} />
        </Enter>
        <Copyright />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  page: { padding: space.lg, paddingBottom: 48, width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.lg },

  hero: { backgroundColor: colors.ink, borderRadius: radius.xl, padding: space.xl, alignItems: 'center' },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.accentDeep, alignItems: 'center', justifyContent: 'center' },
  initials: { color: '#fff', fontSize: 32, fontWeight: '900' },
  name: { color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: -0.5, marginTop: space.md, textAlign: 'center' },
  email: { color: '#C9C4BA', fontSize: 15, marginTop: 4 },
  badge: { color: '#E9C46A', fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', marginTop: space.md },

  stats: { flexDirection: 'row', gap: space.md },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: space.lg, alignItems: 'center' },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },

  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.xl },
  cardTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: space.lg },
  links: { padding: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52, paddingHorizontal: space.md, borderRadius: radius.sm },
  rowActive: { backgroundColor: colors.paper },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
});
