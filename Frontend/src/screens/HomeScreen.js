import React, { useEffect, useState, useContext } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, SafeAreaView, TouchableOpacity } from 'react-native';
import { getBooks } from '../api/books';
import BookCard from '../components/BookCard';
import { AuthContext } from '../context/AuthContext';
import { CartContext } from '../context/CartContext';

export default function HomeScreen({ navigation }) {
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const { logout, user } = useContext(AuthContext);
  const { cartCount } = useContext(CartContext);

  useEffect(() => {
    loadBooks();
  }, []);

  const loadBooks = async () => {
    try {
      const data = await getBooks();
      setBooks(data);
    } catch (e) {
      console.error('Error fetching books', e);
    } finally {
      setLoading(false);
    }
  };

  const renderHeader = () => (
    <View style={styles.header}>
      <View>
        <Text style={styles.greeting}>Hello, {user?.full_name || 'User'}</Text>
        <Text style={styles.title}>Discover Books</Text>
      </View>
      <View style={styles.headerActions}>
        <TouchableOpacity style={styles.cartBtn} onPress={() => navigation.navigate('Cart')}>
          <Text style={styles.cartText}>Cart ({cartCount})</Text>
        </TouchableOpacity>
        {user?.is_admin && (
          <TouchableOpacity style={styles.adminBtn} onPress={() => navigation.navigate('AdminDashboard')}>
            <Text style={styles.adminText}>Admin</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {renderHeader()}
      {loading ? (
        <ActivityIndicator size="large" color="#4f46e5" style={styles.loader} />
      ) : (
        <FlatList
          data={books}
          keyExtractor={(item) => item.id.toString()}
          numColumns={2}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <BookCard 
              book={item} 
              onPress={() => navigation.navigate('BookDetail', { id: item.id })}
            />
          )}
        />
      )}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => navigation.navigate('Chat')}
      >
        <Text style={styles.fabText}>💬 AI Tutor</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f9fafb' },
  header: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6'
  },
  greeting: { fontSize: 14, color: '#6b7280' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#1f2937' },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  cartBtn: { backgroundColor: '#4f46e5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginRight: 8 },
  cartText: { color: '#fff', fontWeight: 'bold' },
  adminBtn: { backgroundColor: '#1e1b4b', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, marginRight: 8 },
  adminText: { color: '#fff', fontWeight: 'bold' },
  logoutBtn: { paddingHorizontal: 8 },
  logoutText: { color: '#ef4444', fontWeight: 'bold' },
  list: { padding: 8 },
  loader: { marginTop: 40 },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    backgroundColor: '#4f46e5',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 30,
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    flexDirection: 'row',
    alignItems: 'center',
  },
  fabText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
