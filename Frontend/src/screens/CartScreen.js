import React, { useContext, useState } from 'react';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';
import { checkoutCart } from '../api/orders';
import Button from '../components/Button';
import { CartContext } from '../context/CartContext';

export default function CartScreen({ navigation }) {
  const [loading, setLoading] = useState(false);
  const { setCartCount } = useContext(CartContext);

  const handleCheckout = async () => {
    setLoading(true);
    try {
      await checkoutCart();
      setCartCount(0);
      alert('Checkout successful!');
      navigation.navigate('OrderHistory');
    } catch (e) {
      alert(e.response?.data?.detail || 'Checkout failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>Your Cart</Text>
        <Text style={styles.subtitle}>Ready to checkout?</Text>
        <View style={{ flex: 1 }} />
        
        <Button 
          title="Proceed to Checkout" 
          onPress={handleCheckout} 
          loading={loading} 
        />
        <Button 
          title="Go Back" 
          type="secondary" 
          onPress={() => navigation.goBack()} 
          style={{ marginTop: 12 }}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  content: { flex: 1, padding: 24 },
  title: { fontSize: 32, fontWeight: 'bold', color: '#1f2937', marginBottom: 8 },
  subtitle: { fontSize: 16, color: '#6b7280' },
});
