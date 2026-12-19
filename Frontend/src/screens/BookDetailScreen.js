import React, { useEffect, useState, useContext } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ActivityIndicator, ScrollView } from 'react-native';
import { getBookDetail } from '../api/books';
import Button from '../components/Button';
import { CartContext } from '../context/CartContext';

export default function BookDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const { add } = useContext(CartContext);

  useEffect(() => {
    loadDetail();
  }, [id]);

  const loadDetail = async () => {
    try {
      const data = await getBookDetail(id);
      setBook(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleAddToCart = async () => {
    setAdding(true);
    try {
      await add(id, 1);
      alert('Added to Cart!');
    } catch (e) {
      alert(e.response?.data?.detail || 'Failed to add to cart');
    } finally {
      setAdding(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#4f46e5" />
      </SafeAreaView>
    );
  }

  if (!book) return null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.imagePlaceholder}>
          <Text style={styles.imageText}>Book Cover</Text>
        </View>
        
        <View style={styles.content}>
          <View style={styles.header}>
            <Text style={styles.title}>{book.title}</Text>
            <Text style={styles.price}>${book.price}</Text>
          </View>
          <Text style={styles.author}>by {book.author}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{book.category}</Text>
          </View>
          
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description}>{book.description}</Text>
          
          <Text style={styles.stock}>In Stock: {book.stock}</Text>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button 
          title="Back" 
          type="secondary" 
          onPress={() => navigation.goBack()} 
          style={styles.backBtn}
        />
        <Button 
          title="Add to Cart" 
          onPress={handleAddToCart} 
          loading={adding} 
          style={styles.addBtn}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { flexGrow: 1 },
  imagePlaceholder: { height: 300, backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center' },
  imageText: { color: '#9ca3af', fontSize: 18, fontWeight: 'bold' },
  content: { padding: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1f2937', flex: 1, marginRight: 16 },
  price: { fontSize: 24, fontWeight: 'bold', color: '#4f46e5' },
  author: { fontSize: 16, color: '#6b7280', marginTop: 8 },
  badge: { alignSelf: 'flex-start', backgroundColor: '#e0e7ff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginTop: 16 },
  badgeText: { color: '#4f46e5', fontWeight: '600', fontSize: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1f2937', marginTop: 32, marginBottom: 8 },
  description: { fontSize: 16, color: '#4b5563', lineHeight: 24 },
  stock: { marginTop: 24, fontSize: 14, color: '#059669', fontWeight: '600' },
  footer: { flexDirection: 'row', padding: 16, borderTopWidth: 1, borderTopColor: '#f3f4f6', backgroundColor: '#fff' },
  backBtn: { flex: 1, marginRight: 8 },
  addBtn: { flex: 2, marginLeft: 8 },
});
