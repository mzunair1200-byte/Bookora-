import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform, SafeAreaView, Animated, ScrollView, Switch } from 'react-native';
import { registerUser } from '../api/auth';
import Input from '../components/Input';
import Button from '../components/Button';
import { LinearGradient } from 'expo-linear-gradient';

export default function RegisterScreen({ navigation }) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminSecret, setAdminSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      })
    ]).start();
  }, []);

  const handleRegister = async () => {
    if (!email || !password || !fullName) return setError('All fields are required');
    setLoading(true);
    setError('');
    try {
      await registerUser(email, password, fullName, isAdmin ? adminSecret : null);
      // Once registered, navigate back to login
      navigation.goBack();
    } catch (e) {
      console.log("Registration API Error Details:", e);
      if (e.message === 'Network Error') {
        setError('Network Error: Cannot reach the backend. Check Windows Firewall or WiFi connection.');
      } else {
        setError(e.response?.data?.detail || e.message || 'Registration failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <LinearGradient colors={['#e0e7ff', '#ffffff']} style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardView}
        >
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <Animated.View style={[styles.formContainer, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
              <View style={styles.header}>
                <View style={styles.logoPlaceholder}>
                  <Text style={styles.logoText}>B</Text>
                </View>
                <Text style={styles.title}>Create Account</Text>
                <Text style={styles.subtitle}>Join Bookora today</Text>
              </View>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <View style={styles.form}>
                <Input 
                  label="Full Name" 
                  placeholder="John Doe"
                  value={fullName}
                  onChangeText={setFullName}
                />
                <Input 
                  label="Email Address" 
                  placeholder="Enter your email"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
                <Input 
                  label="Password" 
                  placeholder="Create a password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />

                <View style={styles.switchContainer}>
                  <Text style={styles.switchLabel}>Register as Administrator</Text>
                  <Switch 
                    value={isAdmin} 
                    onValueChange={setIsAdmin} 
                    trackColor={{ false: "#d1d5db", true: "#818cf8" }}
                    thumbColor={isAdmin ? "#4f46e5" : "#f3f4f6"}
                  />
                </View>

                {isAdmin && (
                  <Input 
                    label="Admin Secret Code" 
                    placeholder="Enter secret code"
                    value={adminSecret}
                    onChangeText={setAdminSecret}
                    secureTextEntry
                  />
                )}
                
                <Button title="Sign Up" onPress={handleRegister} loading={loading} style={styles.button} />
                
                <View style={styles.footer}>
                  <Text style={styles.footerText}>Already have an account? </Text>
                  <Text style={styles.footerLink} onPress={() => navigation.goBack()}>
                    Sign In
                  </Text>
                </View>
              </View>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  keyboardView: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  formContainer: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 5,
  },
  header: { alignItems: 'center', marginBottom: 32 },
  logoPlaceholder: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#4f46e5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  logoText: { color: '#ffffff', fontSize: 32, fontWeight: 'bold' },
  title: { fontSize: 28, fontWeight: 'bold', color: '#1f2937', marginBottom: 8 },
  subtitle: { fontSize: 16, color: '#6b7280', textAlign: 'center' },
  form: { width: '100%' },
  switchContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 12 },
  switchLabel: { fontSize: 16, color: '#374151', fontWeight: '500' },
  button: { marginBottom: 24, marginTop: 16 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  footerText: { color: '#6b7280', fontSize: 14 },
  footerLink: { color: '#4f46e5', fontSize: 14, fontWeight: 'bold' },
  errorText: { color: '#ef4444', marginBottom: 16, textAlign: 'center', fontWeight: '500' },
});
