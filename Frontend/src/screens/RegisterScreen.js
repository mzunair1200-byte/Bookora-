import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { registerUser } from '../api/auth';
import { AuthContext } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';
import Input from '../components/Input';
import Button from '../components/Button';
import { FormError, authErrorMessage } from './LoginScreen';
import { colors } from '../theme';

const MIN_PASSWORD = 8; // matches the backend rule

export default function RegisterScreen({ navigation }) {
  const { login } = useContext(AuthContext);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD;

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password) return setError('Please fill in all fields.');
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    setLoading(true);
    setError('');
    try {
      await registerUser(email.trim(), password, fullName.trim());
      await login(email.trim(), password); // straight into the app, no second form
    } catch (e) {
      const detail = e?.response?.data?.detail;
      // FastAPI validation errors come back as a list
      setError(Array.isArray(detail) ? 'Please check your email address.' : authErrorMessage(e, 'Registration failed. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="It takes less than a minute">
      <FormError text={error} />
      <Input label="Full name" icon="person-outline" placeholder="Muhammad Zunair" value={fullName} onChangeText={setFullName} autoComplete="name" />
      <Input
        label="Email" icon="mail-outline" placeholder="you@example.com" value={email} onChangeText={setEmail}
        keyboardType="email-address" autoCapitalize="none" autoComplete="email"
      />
      <Input
        label="Password" icon="lock-closed-outline" placeholder="At least 8 characters" value={password} onChangeText={setPassword}
        secureTextEntry autoComplete="new-password"
        hint={tooShort ? `${MIN_PASSWORD - password.length} more characters needed` : `Minimum ${MIN_PASSWORD} characters`}
        error={null}
      />

      <Button title="Create account" onPress={handleRegister} loading={loading} style={{ marginTop: 8 }} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>Already have an account? </Text>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="link">
          <Text style={styles.footerLink}>Sign in</Text>
        </Pressable>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' },
  footerText: { color: colors.inkSoft, fontSize: 14 },
  footerLink: { color: colors.accentDeep, fontSize: 14, fontWeight: '800' },
});
