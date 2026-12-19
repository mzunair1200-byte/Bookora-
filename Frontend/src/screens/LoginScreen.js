import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { AnimatePresence, MotiView } from 'moti';
import { AuthContext } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import Input from '../components/Input';
import Button from '../components/Button';
import { colors, radius } from '../theme';

/** Turn an API/network failure into a short, human message. */
export function authErrorMessage(e, fallback) {
  if (e?.message === 'Network Error') return "Can't reach the server. Check your connection and that the backend is running.";
  return e?.response?.data?.detail || fallback;
}

export function FormError({ text }) {
  return (
    <AnimatePresence>
      {!!text && (
        <MotiView
          key={text}
          from={{ opacity: 0, translateY: -6 }}
          animate={{ opacity: 1, translateY: 0 }}
          exit={{ opacity: 0 }}
          style={styles.error}
          accessibilityRole="alert"
        >
          <Text style={styles.errorText}>{text}</Text>
        </MotiView>
      )}
    </AnimatePresence>
  );
}

export default function LoginScreen({ navigation }) {
  const { login } = useContext(AuthContext);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setLoading(true);
    setError('');
    try {
      await login(email.trim(), password);
    } catch (e) {
      setError(authErrorMessage(e, 'Login failed. Please try again.'));
      setLoading(false); // on success this screen unmounts, so only reset on failure
    }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to your Bookora account">
      <FormError text={error} />
      <Input
        label="Email"
        icon="mail-outline"
        placeholder="you@example.com"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        returnKeyType="next"
      />
      <Input
        label="Password"
        icon="lock-closed-outline"
        placeholder="Your password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={handleLogin}
      />
      <Button title="Sign in" onPress={handleLogin} loading={loading} style={{ marginTop: 8 }} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>New to Bookora? </Text>
        <Pressable onPress={() => navigation.navigate('Register')} accessibilityRole="link">
          <Text style={styles.footerLink}>Create an account</Text>
        </Pressable>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  error: { backgroundColor: colors.accentSoft, borderRadius: radius.sm, padding: 12, marginBottom: 16 },
  errorText: { color: '#8F2D1E', fontWeight: '600', fontSize: 14 },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' },
  footerText: { color: colors.inkSoft, fontSize: 14 },
  footerLink: { color: colors.accentDeep, fontSize: 14, fontWeight: '800' },
});
