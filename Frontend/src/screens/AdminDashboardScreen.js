// Store admin: live numbers, books (add / edit / restock / delete), every order, and who is an admin.
// Layout: stats strip -> "Running low" -> tabs (Books | Orders | People). Editing opens a sheet.
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ScrollView, Pressable, TextInput, Modal,
  useWindowDimensions, ActivityIndicator,
} from 'react-native';
import { MotiView, AnimatePresence } from 'moti';
import { Easing } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { AuthContext } from '../context/AuthContext';
import {
  getStats, getAllOrders, getUsers, setAdmin, getAllBooks, createBook, updateBook, deleteBook,
  backfillCovers, errorText,
} from '../api/admin';
import { uploadCover } from '../api/books';
import pickImage from '../components/pickImage';
import Button from '../components/Button';
import Input from '../components/Input';
import BookCover from '../components/BookCover';
import { ScreenHeader, IconButton, EmptyState, Skeleton, Notice, useDelayed } from '../components/ui';
import { colors, radius, space, shadow, tabular, money, easeOut } from '../theme';

const EASE_OUT = Easing.bezier(...easeOut);
const MAX_W = 1080;
const WIDE = 760;
const DANGER = '#B23A17'; // 5.4:1 on white, 4.6:1 on accentSoft
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function AdminDashboardScreen({ navigation }) {
  const { user } = useContext(AuthContext);
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;

  const [tab, setTab] = useState('books');
  const [stats, setStats] = useState(null);
  const [books, setBooks] = useState(null);   // null = not loaded yet
  const [orders, setOrders] = useState(null);
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);   // { text, tone, at }
  const [editing, setEditing] = useState(null); // null | { book } (book = null means "new book")

  const say = useCallback((text, tone = 'success') => setToast({ text, tone, at: Date.now() }), []);
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const loadStats = useCallback(async () => {
    try { setStats(await getStats()); } catch (e) { setError(errorText(e, "Couldn't load the store numbers.")); }
  }, []);
  const loadBooks = useCallback(async () => {
    try { setBooks(await getAllBooks()); } catch (e) { setError(errorText(e, "Couldn't load books.")); }
  }, []);
  const loadOrders = useCallback(async () => {
    try { setOrders(await getAllOrders()); } catch (e) { setError(errorText(e, "Couldn't load orders.")); }
  }, []);
  const loadUsers = useCallback(async () => {
    try { setUsers(await getUsers()); } catch (e) { setError(errorText(e, "Couldn't load people.")); }
  }, []);

  useEffect(() => { loadStats(); loadBooks(); }, [loadStats, loadBooks]);
  // Orders and people load the first time their tab is opened
  useEffect(() => {
    if (tab === 'orders' && orders === null) loadOrders();
    if (tab === 'people' && users === null) loadUsers();
  }, [tab, orders, users, loadOrders, loadUsers]);

  const reloadAll = () => {
    setError('');
    loadStats(); loadBooks();
    if (orders !== null) loadOrders();
    if (users !== null) loadUsers();
  };

  // A book was saved / deleted in the editor: update the list in place, refresh the numbers
  const onSaved = (saved, isNew) => {
    setBooks((list) => (isNew ? [...(list || []), saved] : (list || []).map((b) => (b.id === saved.id ? saved : b))));
    setEditing(null);
    loadStats();
    say(isNew ? `Added “${saved.title}”` : `Saved “${saved.title}”`);
  };
  const onDeleted = (book) => {
    setBooks((list) => (list || []).filter((b) => b.id !== book.id));
    setEditing(null);
    loadStats();
    say(`Deleted “${book.title}”`);
  };

  const categories = useMemo(
    () => [...new Set((books || []).map((b) => b.category).filter(Boolean))].sort(),
    [books],
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Store admin"
        subtitle={user?.email}
        onBack={() => navigation.goBack()}
        maxWidth={MAX_W}
        right={<IconButton icon="refresh" label="Refresh" onPress={reloadAll} />}
      />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingHorizontal: wide ? space.xxl : space.lg }]}>
        <View style={styles.column}>
          {!!error && (
            <Notice style={{ marginBottom: space.lg }} action={
              <Pressable onPress={reloadAll} accessibilityRole="button" style={styles.noticeBtn}>
                <Text style={styles.noticeBtnText}>Try again</Text>
              </Pressable>
            }>{error}</Notice>
          )}

          <StatsStrip stats={stats} wide={wide} />
          <RunningLow stats={stats} onOpen={(b) => setEditing({ book: (books || []).find((x) => x.id === b.id) || b })} />

          <Tabs tab={tab} onChange={setTab} counts={{ books: stats?.books, orders: stats?.orders, people: stats?.users }} />

          {tab === 'books' && (
            <BooksTab
              books={books}
              wide={wide}
              onAdd={() => setEditing({ book: null })}
              onOpen={(b) => setEditing({ book: b })}
              onCovers={async () => {
                try {
                  const r = await backfillCovers();
                  await loadBooks();
                  if (r.checked === 0) say('Every book already has a cover.');
                  else if (r.found === 0) say(`No covers found for ${plural(r.checked, 'book')}. Add an ISBN or paste a URL.`, 'warning');
                  else say(`Found ${r.found} of ${plural(r.checked, 'missing cover')}.`);
                } catch (e) { say(errorText(e, 'Cover lookup failed.'), 'warning'); }
              }}
            />
          )}
          {tab === 'orders' && <OrdersTab orders={orders} wide={wide} />}
          {tab === 'people' && (
            <PeopleTab
              users={users}
              me={user}
              onToggle={async (u) => {
                const name = u.full_name || u.email;
                try {
                  const updated = await setAdmin(u.id, !u.is_admin);
                  setUsers((list) => list.map((x) => (x.id === u.id ? updated : x)));
                  loadStats();
                  say(updated.is_admin ? `${name} is now an admin` : `${name} is no longer an admin`);
                } catch (e) { say(errorText(e, "Couldn't change that role."), 'warning'); }
              }}
            />
          )}
        </View>
      </ScrollView>

      <Toast toast={toast} />
      <BookEditor
        open={!!editing}
        book={editing?.book || null}
        categories={categories}
        wide={wide}
        onClose={() => setEditing(null)}
        onSaved={onSaved}
        onDeleted={onDeleted}
      />
    </SafeAreaView>
  );
}

/* ------------------------------------------------------------------ stats */
function StatsStrip({ stats, wide }) {
  const late = useDelayed(!stats, 300);
  const tiles = stats && [
    { key: 'revenue', label: 'Revenue', value: money(stats.revenue), hero: true, sub: plural(stats.orders, 'order') },
    { key: 'sold', label: 'Copies sold', value: stats.units_sold, sub: 'All time' },
    { key: 'books', label: 'Books', value: stats.books, sub: stats.out_of_stock ? `${stats.out_of_stock} sold out` : 'All in stock', warn: !!stats.out_of_stock },
    { key: 'people', label: 'Accounts', value: stats.users, sub: plural(stats.admins, 'admin') },
  ];
  return (
    <View style={[styles.stats, wide && styles.statsWide]}>
      {(tiles || [{}, {}, {}, {}]).map((t, i) => (
        <View key={t.key || i} style={[styles.stat, wide ? styles.statWide : (i === 0 ? styles.statFull : styles.statThird), t.hero && styles.statHero]}>
          {!t.key ? (
            late ? (<><Skeleton width={70} height={12} /><Skeleton width={90} height={28} style={{ marginTop: 10 }} /></>) : null
          ) : (
            <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: 'timing', duration: 220, easing: EASE_OUT }}>
              <Text style={[styles.statLabel, t.hero && styles.onInkSoft]}>{t.label}</Text>
              <Text style={[styles.statValue, tabular, t.hero && { color: '#fff' }]} numberOfLines={1}>{t.value}</Text>
              <Text style={[styles.statSub, t.hero && styles.onInkSoft, t.warn && { color: colors.warning }]} numberOfLines={1}>{t.sub}</Text>
            </MotiView>
          )}
        </View>
      ))}
    </View>
  );
}

function RunningLow({ stats, onOpen }) {
  if (!stats || stats.low_stock.length === 0) return null;
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={styles.sectionTitle}>Running low</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.md, paddingVertical: 2 }}>
        {stats.low_stock.map((b) => (
          <Pressable
            key={b.id}
            onPress={() => onOpen(b)}
            accessibilityRole="button"
            accessibilityLabel={`${b.title}, ${b.stock <= 0 ? 'sold out' : `${b.stock} left`}. Edit`}
            style={({ pressed, hovered }) => [styles.lowCard, hovered && styles.rowHover, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
          >
            <BookCover book={b} width={40} compact style={{ borderRadius: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.lowTitle} numberOfLines={2}>{b.title}</Text>
              <StockPill stock={b.stock} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

function StockPill({ stock }) {
  const out = stock <= 0;
  const low = stock > 0 && stock <= 3;
  const look = out ? [colors.accentSoft, DANGER] : low ? [colors.warningSoft, colors.warning] : ['#EFEBE4', colors.inkSoft];
  return (
    <View style={[styles.pill, { backgroundColor: look[0] }]}>
      <Text style={[styles.pillText, tabular, { color: look[1] }]}>{out ? 'Sold out' : `${stock} in stock`}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ tabs */
function Tabs({ tab, onChange, counts }) {
  const items = [['books', 'Books'], ['orders', 'Orders'], ['people', 'People']];
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {items.map(([key, label]) => {
        const on = tab === key;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={({ hovered }) => [styles.tab, on && styles.tabOn, hovered && !on && { backgroundColor: '#EFEBE4' }]}
          >
            <Text style={[styles.tabText, on && { color: '#fff' }]}>{label}</Text>
            {counts[key] != null && (
              <Text style={[styles.tabCount, tabular, on && styles.onInkSoft]}>{counts[key]}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ books */
function BooksTab({ books, wide, onAdd, onOpen, onCovers }) {
  const [q, setQ] = useState('');
  const [finding, setFinding] = useState(false);
  const late = useDelayed(books === null, 300);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!books) return [];
    return s ? books.filter((b) => `${b.title} ${b.author} ${b.category}`.toLowerCase().includes(s)) : books;
  }, [books, q]);
  const missingCovers = (books || []).filter((b) => !b.cover_url).length;

  return (
    <View>
      <View style={[styles.toolbar, !wide && styles.toolbarStack]}>
        <View style={[styles.search, wide && styles.searchGrow]}>
          <Ionicons name="search" size={18} color={colors.inkMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search books"
            placeholderTextColor={colors.inkMuted}
            style={styles.searchInput}
            accessibilityLabel="Search books"
          />
          {!!q && <IconButton icon="close" label="Clear search" tone="ghost" size={18} onPress={() => setQ('')} />}
        </View>
        <View style={styles.toolbarBtns}>
          {missingCovers > 0 && (
            <Button
              type="secondary"
              title={`Find ${plural(missingCovers, 'cover')}`}
              loading={finding}
              onPress={async () => { setFinding(true); await onCovers(); setFinding(false); }}
              style={!wide && { flex: 1 }}
            />
          )}
          <Button title="Add book" icon={<Ionicons name="add" size={20} color="#fff" />} onPress={onAdd} style={!wide && { flex: 1 }} />
        </View>
      </View>

      {books === null ? (
        late ? <ListSkeleton /> : <View style={{ height: 240 }} />
      ) : books.length === 0 ? (
        <EmptyState icon="library-outline" title="No books yet" body="Add the first book and it shows up in the store right away." />
      ) : shown.length === 0 ? (
        <EmptyState icon="search" title="No books match" body={`Nothing for “${q.trim()}”. Try a title, author or category.`} />
      ) : (
        <View style={styles.list}>
          {shown.map((b, i) => (
            <Pressable
              key={b.id}
              onPress={() => onOpen(b)}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${b.title}`}
              style={({ hovered, pressed }) => [styles.row, i > 0 && styles.rowLine, (hovered || pressed) && styles.rowHover]}
            >
              <BookCover book={b} width={40} compact style={{ borderRadius: 6 }} />
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle} numberOfLines={1}>{b.title}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>{b.author}{wide ? '' : ` · ${money(b.price)}`}</Text>
              </View>
              {wide && <Text style={styles.rowCat} numberOfLines={1}>{b.category}</Text>}
              {wide && <Text style={[styles.rowPrice, tabular]}>{money(b.price)}</Text>}
              <View style={wide && { width: 104, alignItems: 'flex-end' }}><StockPill stock={b.stock} /></View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ orders */
function OrdersTab({ orders, wide }) {
  const [open, setOpen] = useState(null);
  const late = useDelayed(orders === null, 300);
  if (orders === null) return late ? <ListSkeleton /> : <View style={{ height: 240 }} />;
  if (orders.length === 0) {
    return <EmptyState icon="receipt-outline" title="No orders yet" body="When customers check out, their orders show up here, newest first." />;
  }
  return (
    <View style={styles.list}>
      {orders.map((o, i) => {
        const isOpen = open === o.id;
        const copies = o.items.reduce((n, it) => n + it.quantity, 0);
        return (
          <View key={o.id} style={i > 0 && styles.rowLine}>
            <Pressable
              onPress={() => setOpen(isOpen ? null : o.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              accessibilityLabel={`Order ${o.id} from ${o.customer_name || o.customer_email}, ${money(o.total_price)}`}
              style={({ hovered }) => [styles.row, hovered && styles.rowHover]}
            >
              <View style={styles.orderNo}><Text style={[styles.orderNoText, tabular]}>#{o.id}</Text></View>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle} numberOfLines={1}>{o.customer_name || o.customer_email}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {fmtDate(o.created_at)} · {plural(copies, 'copy', 'copies')}{wide && o.customer_name ? ` · ${o.customer_email}` : ''}
                </Text>
              </View>
              <Text style={[styles.rowPrice, tabular]}>{money(o.total_price)}</Text>
              <MotiView animate={{ rotate: isOpen ? '90deg' : '0deg' }} transition={{ type: 'timing', duration: 180, easing: EASE_OUT }}>
                <Ionicons name="chevron-forward" size={18} color={colors.inkMuted} />
              </MotiView>
            </Pressable>
            {isOpen && (
              <MotiView
                from={{ opacity: 0, translateY: -4 }}
                animate={{ opacity: 1, translateY: 0 }}
                transition={{ type: 'timing', duration: 200, easing: EASE_OUT }}
                style={styles.orderItems}
              >
                {o.items.map((it) => (
                  <View key={it.id} style={styles.orderItem}>
                    {it.book ? <BookCover book={it.book} width={28} compact style={{ borderRadius: 4 }} /> : <View style={{ width: 28 }} />}
                    <Text style={styles.orderItemTitle} numberOfLines={1}>{it.book?.title || 'Deleted book'}</Text>
                    <Text style={[styles.rowSub, tabular, { marginTop: 0 }]}>{it.quantity} × {money(it.price)}</Text>
                  </View>
                ))}
              </MotiView>
            )}
          </View>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ people */
function PeopleTab({ users, me, onToggle }) {
  const [busy, setBusy] = useState(null);
  const late = useDelayed(users === null, 300);
  if (users === null) return late ? <ListSkeleton /> : <View style={{ height: 240 }} />;
  return (
    <View>
      <Text style={styles.helper}>
        {me?.is_developer
          ? 'To add an admin, ask them to create an account first, then tap “Make admin” next to their name.'
          : 'Only the developer can add or remove admins.'}
      </Text>
      <View style={styles.list}>
        {users.map((u, i) => {
          const isMe = u.id === me?.id;
          const name = u.full_name || u.email.split('@')[0];
          return (
            <View key={u.id} style={[styles.row, i > 0 && styles.rowLine]}>
              <View style={[styles.avatar, u.is_admin && { backgroundColor: colors.ink }]}>
                <Text style={[styles.avatarText, u.is_admin && { color: '#fff' }]}>{name.slice(0, 1).toUpperCase()}</Text>
              </View>
              <View style={styles.rowMain}>
                <View style={styles.nameLine}>
                  <Text style={[styles.rowTitle, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
                  {u.is_admin && <View style={styles.badge}><Text style={styles.badgeText}>{u.is_developer ? 'Developer' : 'Admin'}</Text></View>}
                </View>
                <Text style={styles.rowSub} numberOfLines={1}>{u.email} · {plural(u.orders, 'order')}</Text>
              </View>
              {isMe ? (
                <Text style={styles.youText}>You</Text>
              ) : me?.is_developer && !u.is_developer && (
                <Pressable
                  onPress={async () => { setBusy(u.id); await onToggle(u); setBusy(null); }}
                  disabled={busy === u.id}
                  accessibilityRole="button"
                  accessibilityLabel={u.is_admin ? `Remove admin from ${name}` : `Make ${name} an admin`}
                  style={({ hovered, pressed }) => [
                    styles.roleBtn, u.is_admin ? styles.roleBtnOff : styles.roleBtnOn,
                    hovered && (u.is_admin ? { backgroundColor: '#EFEBE4' } : { backgroundColor: '#34322D' }),
                    { transform: [{ scale: pressed ? 0.97 : 1 }] },
                  ]}
                >
                  {busy === u.id
                    ? <ActivityIndicator size="small" color={u.is_admin ? colors.ink : '#fff'} />
                    : <Text style={[styles.roleBtnText, { color: u.is_admin ? colors.ink : '#fff' }]}>{u.is_admin ? 'Remove admin' : 'Make admin'}</Text>}
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ListSkeleton() {
  return (
    <View style={styles.list}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.row, i > 0 && styles.rowLine]}>
          <Skeleton width={40} height={58} radius={6} />
          <View style={{ flex: 1, gap: 8 }}><Skeleton width="55%" height={14} /><Skeleton width="35%" height={12} /></View>
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ toast */
function Toast({ toast }) {
  return (
    <View pointerEvents="none" style={styles.toastWrap}>
      <AnimatePresence>
        {toast && (
          <MotiView
            key={toast.at}
            from={{ opacity: 0, translateY: 12 }}
            animate={{ opacity: 1, translateY: 0 }}
            exit={{ opacity: 0, translateY: 8 }}
            transition={{ type: 'timing', duration: 220, easing: EASE_OUT }}
            style={styles.toast}
            accessibilityLiveRegion="polite"
          >
            <Ionicons name={toast.tone === 'success' ? 'checkmark-circle' : 'alert-circle'} size={18} color={toast.tone === 'success' ? '#8FD3B0' : '#F4B38E'} />
            <Text style={styles.toastText}>{toast.text}</Text>
          </MotiView>
        )}
      </AnimatePresence>
    </View>
  );
}

/* ------------------------------------------------------------------ editor sheet */
const EMPTY = { title: '', author: '', price: '', stock: '', category: '', isbn: '', cover_url: '', description: '' };
const isUrl = (s) => /^https?:\/\/\S+$/.test(s.trim());

function BookEditor({ open, book, categories, wide, onClose, onSaved, onDeleted }) {
  const isNew = !book;
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [picture, setPicture] = useState(null); // { blob, preview } chosen but not yet saved
  const [createdId, setCreatedId] = useState(null); // set if the book saved but its picture didn't

  // Fill the form each time the sheet opens
  useEffect(() => {
    if (!open) return;
    setForm(book ? {
      title: book.title || '', author: book.author || '', price: String(book.price ?? ''),
      stock: String(book.stock ?? ''), category: book.category || '', isbn: book.isbn || '',
      cover_url: book.cover_url || '', description: book.description || '',
    } : EMPTY);
    setErrors({}); setServerError(''); setConfirmDelete(false); setPicture(null); setCreatedId(null);
  }, [open, book]);

  const set = (k) => (v) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const bump = (d) => set('stock')(String(Math.max(0, (parseInt(form.stock, 10) || 0) + d)));

  const validate = () => {
    const e = {};
    if (!form.title.trim()) e.title = 'Add a title';
    if (!form.author.trim()) e.author = 'Add an author';
    if (!form.category.trim()) e.category = 'Pick or type a category';
    const price = Number(form.price);
    if (!form.price.trim() || !Number.isFinite(price) || price <= 0) e.price = 'Above 0, like 29.99';
    const stock = Number(form.stock);
    if (!form.stock.trim() || !Number.isInteger(stock) || stock < 0) e.stock = 'Whole number, 0 or more';
    if (form.cover_url.trim() && !isUrl(form.cover_url)) e.cover_url = 'Must be a web link starting with https://';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true); setServerError('');
    const body = {
      title: form.title.trim(), author: form.author.trim(), price: Number(form.price), stock: Number(form.stock),
      category: form.category.trim(), isbn: form.isbn.trim() || null,
      cover_url: form.cover_url.trim() || null, description: form.description.trim() || null,
    };
    try {
      const id = isNew ? createdId : book.id;
      let saved = id ? await updateBook(id, body) : await createBook(body);
      if (picture) {
        // Remember the new book first, so trying again after a failed upload doesn't add it twice
        if (isNew) setCreatedId(saved.id);
        saved = await uploadCover(saved.id, picture.blob);
      }
      onSaved(saved, isNew);
    } catch (e) {
      setServerError(errorText(e, "Couldn't save. Check your connection and try again."));
    } finally { setSaving(false); }
  };

  const remove = async () => {
    setDeleting(true); setServerError('');
    try { await deleteBook(book.id); onDeleted(book); } catch (e) {
      setServerError(errorText(e, "Couldn't delete this book."));
      setConfirmDelete(false);
    } finally { setDeleting(false); }
  };

  // The preview cover follows what's typed so far
  const preview = {
    ...(book || {}), title: form.title || 'Untitled', author: form.author || 'Author',
    category: form.category, cover_url: picture ? picture.preview : isUrl(form.cover_url) ? form.cover_url.trim() : null,
  };

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose}>
      <View style={[styles.modalRoot, wide ? styles.modalCenter : styles.modalBottom]}>
        <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ type: 'timing', duration: 200 }} style={StyleSheet.absoluteFill}>
          <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close editor" />
        </MotiView>
        <MotiView
          from={wide ? { opacity: 0, scale: 0.97 } : { translateY: 40, opacity: 0 }}
          animate={wide ? { opacity: 1, scale: 1 } : { translateY: 0, opacity: 1 }}
          transition={{ type: 'timing', duration: 260, easing: EASE_OUT }}
          style={[styles.sheet, wide ? styles.sheetWide : styles.sheetPhone]}
          accessibilityViewIsModal
        >
          <View style={styles.sheetHead}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{isNew ? 'Add a book' : 'Edit book'}</Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>

          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            <View style={styles.previewRow}>
              <BookCover key={preview.cover_url} book={preview} width={72} compact style={{ borderRadius: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.previewTitle} numberOfLines={2}>{form.title || 'Untitled'}</Text>
                <Text style={styles.rowSub} numberOfLines={1}>{form.author || 'Author'}</Text>
                {!picture && !form.cover_url.trim() && (
                  <Text style={styles.hint}>
                    {isNew ? 'No cover link: we look one up on Open Library when you save.' : 'No cover yet. Paste a link, or use “Find covers”.'}
                  </Text>
                )}
              </View>
            </View>

            <Button
              type="secondary"
              title={picture ? 'Choose a different picture' : 'Upload cover picture'}
              onPress={async () => {
                try { setPicture(await pickImage()); setServerError(''); } catch (e) { setServerError(e.message); }
              }}
              style={{ marginBottom: space.lg }}
            />

            <Input label="Title" value={form.title} onChangeText={set('title')} error={errors.title} placeholder="Learning React" />
            <Input label="Author" value={form.author} onChangeText={set('author')} error={errors.author} placeholder="Alex Banks" />

            <View style={styles.twoCol}>
              <Input label="Price ($)" value={form.price} onChangeText={set('price')} error={errors.price} keyboardType="decimal-pad" placeholder="29.99" style={{ flex: 1 }} />
              <View style={{ flex: 1, marginBottom: 16 }}>
                <Text style={styles.fieldLabel}>Stock</Text>
                <View style={[styles.stepper, errors.stock && { borderColor: colors.accent }]}>
                  <IconButton icon="remove" label="One less" tone="ghost" onPress={() => bump(-1)} disabled={(parseInt(form.stock, 10) || 0) <= 0} />
                  <TextInput
                    value={form.stock}
                    onChangeText={(v) => set('stock')(v.replace(/[^0-9]/g, ''))}
                    keyboardType="number-pad"
                    style={[styles.stepperInput, tabular]}
                    accessibilityLabel="Stock"
                    placeholder="0"
                    placeholderTextColor={colors.inkMuted}
                  />
                  <IconButton icon="add" label="One more" tone="ghost" onPress={() => bump(1)} />
                </View>
                {!!errors.stock && <Text style={[styles.hint, { color: DANGER }]}>{errors.stock}</Text>}
              </View>
            </View>

            <Input label="Category" value={form.category} onChangeText={set('category')} error={errors.category} placeholder="Web Development" style={{ marginBottom: space.sm }} />
            {categories.length > 0 && (
              <View style={styles.chips}>
                {categories.map((c) => {
                  const on = form.category === c;
                  return (
                    <Pressable key={c} onPress={() => set('category')(c)} accessibilityRole="button" hitSlop={4} accessibilityState={{ selected: on }}
                      style={({ hovered }) => [styles.chip, on && styles.chipOn, hovered && !on && { backgroundColor: '#EFEBE4' }]}>
                      <Text style={[styles.chipText, on && { color: '#fff' }]}>{c}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Input label="ISBN (optional)" value={form.isbn} onChangeText={set('isbn')} placeholder="978-1-4920-5172-5" hint="Makes the cover lookup exact." />
            <Input label="Cover image link (optional)" value={form.cover_url} onChangeText={set('cover_url')} error={errors.cover_url} placeholder="https://…" autoCapitalize="none" />

            <Text style={styles.fieldLabel}>Description</Text>
            <TextInput
              value={form.description}
              onChangeText={set('description')}
              multiline
              placeholder="What the book covers. The AI tutor reads this too."
              placeholderTextColor={colors.inkMuted}
              style={styles.textArea}
              accessibilityLabel="Description"
            />

            {!!serverError && <Notice style={{ marginTop: space.lg }}>{serverError}</Notice>}
          </ScrollView>

          <View style={styles.sheetFoot}>
            {!isNew && (confirmDelete ? (
              <View style={styles.confirm}>
                <Text style={styles.confirmText}>Delete for good?</Text>
                <Pressable onPress={remove} disabled={deleting} accessibilityRole="button" accessibilityLabel="Yes, delete"
                  style={({ hovered }) => [styles.dangerBtn, styles.dangerBtnSolid, hovered && { opacity: 0.9 }]}>
                  {deleting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={[styles.dangerText, { color: '#fff' }]}>Delete</Text>}
                </Pressable>
                <Pressable onPress={() => setConfirmDelete(false)} accessibilityRole="button"
                  style={({ hovered }) => [styles.dangerBtn, hovered && { backgroundColor: '#EFEBE4' }]}>
                  <Text style={[styles.dangerText, { color: colors.ink }]}>Keep</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable onPress={() => setConfirmDelete(true)} accessibilityRole="button" accessibilityLabel="Delete book"
                style={({ hovered }) => [styles.dangerBtn, hovered && { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="trash-outline" size={18} color={DANGER} />
                <Text style={styles.dangerText}>Delete</Text>
              </Pressable>
            ))}
            <View style={{ flex: 1 }} />
            {!confirmDelete && <Button title={isNew ? 'Add book' : 'Save changes'} onPress={save} loading={saving} />}
          </View>
        </MotiView>
      </View>
    </Modal>
  );
}

/* ------------------------------------------------------------------ styles */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.paper },
  scroll: { paddingTop: space.md, paddingBottom: 96 },
  column: { width: '100%', maxWidth: MAX_W, alignSelf: 'center' },
  noticeBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginVertical: -12 },
  noticeBtnText: { color: colors.warning, fontWeight: '800', fontSize: 14, textDecorationLine: 'underline' },
  onInkSoft: { color: 'rgba(255,255,255,0.74)' },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  statsWide: { flexWrap: 'nowrap' },
  stat: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.lg, minHeight: 112, borderWidth: 1, borderColor: colors.line },
  statWide: { flex: 1 },
  statFull: { width: '100%' },
  statThird: { flexBasis: '28%', flexGrow: 1, paddingHorizontal: space.md },
  statHero: { backgroundColor: colors.ink, borderColor: colors.ink, ...shadow.card },
  statLabel: { fontSize: 13, fontWeight: '700', color: colors.inkSoft },
  statValue: { fontSize: 30, fontWeight: '800', color: colors.ink, letterSpacing: -0.8, marginTop: 6 },
  statSub: { fontSize: 13, color: colors.inkSoft, marginTop: 2, fontWeight: '600' },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink, marginBottom: space.md },
  lowCard: {
    width: 220, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md,
    backgroundColor: colors.card, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line,
  },
  lowTitle: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 6 },

  tabs: {
    flexDirection: 'row', gap: 4, marginTop: space.xxl, marginBottom: space.lg, padding: 4, alignSelf: 'flex-start',
    backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line,
  },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 18, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.ink },
  tabText: { fontSize: 15, fontWeight: '800', color: colors.ink },
  tabCount: { fontSize: 13, fontWeight: '700', color: colors.inkMuted },

  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  toolbarStack: { flexDirection: 'column', alignItems: 'stretch' },
  searchGrow: { flex: 1 }, // only beside the buttons; stacked on phones it keeps its 52px height
  toolbarBtns: { flexDirection: 'row', gap: space.sm },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 52, paddingLeft: 16, paddingRight: 4,
    backgroundColor: colors.card, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.ink, height: '100%', outlineStyle: 'none' },
  helper: { fontSize: 14, lineHeight: 20, color: colors.inkSoft, marginBottom: space.md },

  list: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 72 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  rowHover: { backgroundColor: '#FAF8F4' },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  rowSub: { fontSize: 13, color: colors.inkSoft, marginTop: 2 },
  rowCat: { width: 150, fontSize: 13, color: colors.inkSoft },
  rowPrice: { width: 80, textAlign: 'right', fontSize: 15, fontWeight: '800', color: colors.ink },
  pill: { paddingHorizontal: 10, height: 26, borderRadius: radius.pill, justifyContent: 'center', alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontWeight: '800' },

  orderNo: { width: 52, height: 40, borderRadius: 10, backgroundColor: '#EFEBE4', alignItems: 'center', justifyContent: 'center' },
  orderNoText: { fontSize: 13, fontWeight: '800', color: colors.ink },
  orderItems: { paddingLeft: 80, paddingRight: space.lg, paddingBottom: space.md, gap: 8 },
  orderItem: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  orderItemTitle: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '600' },

  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#EFEBE4', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontWeight: '800', color: colors.ink },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { backgroundColor: colors.ink, paddingHorizontal: 8, height: 22, borderRadius: radius.pill, justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  youText: { fontSize: 13, fontWeight: '700', color: colors.inkMuted, paddingHorizontal: space.md },
  roleBtn: { height: 44, minWidth: 132, paddingHorizontal: 16, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  roleBtnOn: { backgroundColor: colors.ink },
  roleBtnOff: { borderWidth: 1.5, borderColor: colors.line },
  roleBtnText: { fontSize: 14, fontWeight: '800' },

  toastWrap: { position: 'absolute', left: 16, right: 16, bottom: 28, alignItems: 'center' },
  toast: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.ink,
    paddingHorizontal: 18, paddingVertical: 12, borderRadius: radius.pill, maxWidth: 480, ...shadow.card,
  },
  toastText: { color: '#fff', fontSize: 14, fontWeight: '700', flexShrink: 1 },

  modalRoot: { flex: 1 },
  modalCenter: { justifyContent: 'center', alignItems: 'center' },
  modalBottom: { justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(27,26,23,0.45)' },
  sheet: { backgroundColor: colors.paper, overflow: 'hidden' },
  sheetWide: { width: 560, maxWidth: '92%', maxHeight: '90%', borderRadius: radius.lg, ...shadow.card },
  sheetPhone: { maxHeight: '94%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  sheetHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingLeft: space.xl, paddingRight: space.md, paddingVertical: space.sm,
    borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.card,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  sheetBody: { padding: space.xl },
  sheetFoot: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xl, paddingVertical: space.md,
    borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.card,
  },
  previewRow: { flexDirection: 'row', gap: space.lg, alignItems: 'center', marginBottom: space.xl },
  previewTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  hint: { fontSize: 12, color: colors.inkMuted, marginTop: 6, lineHeight: 17 },
  twoCol: { flexDirection: 'row', gap: space.md },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 7 },
  stepper: {
    flexDirection: 'row', alignItems: 'center', height: 50, paddingHorizontal: 2,
    borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: '#FBFAF7',
  },
  stepperInput: { flex: 1, minWidth: 0, textAlign: 'center', fontSize: 16, fontWeight: '800', color: colors.ink, height: '100%', outlineStyle: 'none' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: space.lg },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, justifyContent: 'center', backgroundColor: colors.card },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  textArea: {
    minHeight: 110, padding: 14, fontSize: 15, lineHeight: 22, color: colors.ink, textAlignVertical: 'top', outlineStyle: 'none',
    borderWidth: 1.5, borderColor: colors.line, borderRadius: radius.sm, backgroundColor: '#FBFAF7',
  },
  dangerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 14, borderRadius: radius.pill },
  dangerBtnSolid: { backgroundColor: DANGER },
  dangerText: { fontSize: 14, fontWeight: '800', color: DANGER },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  confirmText: { fontSize: 14, fontWeight: '700', color: colors.ink, marginRight: 4 },
});
