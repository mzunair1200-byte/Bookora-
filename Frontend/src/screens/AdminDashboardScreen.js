import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, SafeAreaView, ScrollView, Pressable } from 'react-native';
import { getBooks, createBook, uploadCover } from '../api/books';
import pickImage from '../components/pickImage';
import BookCover from '../components/BookCover';
import Input from '../components/Input';
import Button from '../components/Button';
import { ScreenHeader } from '../components/ui';
import { colors, radius, space, type, money } from '../theme';

const EMPTY = { title: '', author: '', price: '', category: '', stock: '', description: '' };

const message = (e) => {
  const detail = e?.response?.data?.detail;
  if (Array.isArray(detail)) return detail.map((d) => `${d.loc.at(-1)}: ${d.msg}`).join('. ');
  return detail || e?.message || 'Something went wrong. Try again.';
};

export default function AdminDashboardScreen({ navigation }) {
  const [form, setForm] = useState(EMPTY);
  const [picture, setPicture] = useState(null);
  const [books, setBooks] = useState([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null); // { ok, text }

  const load = () => getBooks().then(setBooks).catch((e) => setStatus({ ok: false, text: message(e) }));
  useEffect(() => { load(); }, []);

  const field = (key, label, props) => (
    <Input label={label} value={form[key]} onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))} {...props} />
  );

  const choose = async (then) => {
    try {
      await then(await pickImage());
    } catch (e) {
      setStatus({ ok: false, text: message(e) });
    }
  };

  const add = async () => {
    const price = Number(form.price);
    const stock = Number(form.stock);
    if (!form.title.trim() || !form.author.trim() || !form.category.trim() || !(price > 0) || !(stock >= 0) || form.stock === '') {
      return setStatus({ ok: false, text: 'Fill in title, author, category, a price above 0 and the stock.' });
    }
    setSaving(true);
    setStatus(null);
    try {
      const book = await createBook({ ...form, price, stock });
      // The book exists from here on, so a failed upload must not make the admin add it twice
      try {
        if (picture) await uploadCover(book.id, picture.blob);
        setStatus({ ok: true, text: `Added “${book.title}”.` });
      } catch (e) {
        setStatus({ ok: false, text: `Added “${book.title}”, but the picture failed: ${message(e)} Use “Change picture” below.` });
      }
      setForm(EMPTY);
      setPicture(null);
      await load();
    } catch (e) {
      setStatus({ ok: false, text: message(e) });
    } finally {
      setSaving(false);
    }
  };

  const change = (book) => choose(async ({ blob }) => {
    await uploadCover(book.id, blob);
    setStatus({ ok: true, text: `New picture saved for “${book.title}”.` });
    await load();
  });

  return (
    <SafeAreaView style={styles.safe}>
      <ScreenHeader title="Manage books" onBack={() => navigation.goBack()} maxWidth={640} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {!!status && <Text accessibilityRole="alert" style={[styles.status, status.ok ? styles.ok : styles.bad]}>{status.text}</Text>}

        <Text style={styles.heading}>Add a book</Text>
        <Pressable style={styles.drop} onPress={() => choose(async (p) => setPicture(p))} accessibilityRole="button">
          {picture
            ? <Image source={{ uri: picture.preview }} style={styles.preview} resizeMode="contain" />
            : <Text style={type.body}>Choose the cover picture</Text>}
        </Pressable>
        {field('title', 'Title')}
        {field('author', 'Author')}
        {field('category', 'Category', { placeholder: 'AI, Programming…' })}
        {field('price', 'Price', { keyboardType: 'decimal-pad' })}
        {field('stock', 'Copies in stock', { keyboardType: 'number-pad' })}
        {field('description', 'Description')}
        <Button title="Add book" type="accent" onPress={add} loading={saving} />

        <Text style={[styles.heading, { marginTop: space.xxl }]}>Your books</Text>
        {books.map((book) => (
          <View key={book.id} style={styles.row}>
            <BookCover book={book} width={44} />
            <View style={styles.meta}>
              <Text style={styles.name} numberOfLines={1}>{book.title}</Text>
              <Text style={type.label}>{money(book.price)}</Text>
            </View>
            <Pressable onPress={() => change(book)} style={styles.change} accessibilityRole="button" accessibilityLabel={`Change picture of ${book.title}`}>
              <Text style={styles.changeText}>Change picture</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: space.xl },
  heading: { ...type.title, marginBottom: space.lg },
  status: { padding: space.md, borderRadius: radius.sm, marginBottom: space.lg, fontWeight: '700' },
  ok: { backgroundColor: colors.successSoft, color: colors.success },
  bad: { backgroundColor: colors.warningSoft, color: colors.warning },
  drop: { height: 240, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.inkMuted, alignItems: 'center', justifyContent: 'center', marginBottom: space.lg, backgroundColor: colors.card },
  preview: { width: '100%', height: '92%' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.line },
  meta: { flex: 1, marginHorizontal: space.md },
  name: { fontWeight: '800', color: colors.ink },
  change: { height: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  changeText: { color: colors.ink, fontWeight: '800', textDecorationLine: 'underline' },
});
