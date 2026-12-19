import React, { useState, useContext } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { AnimatePresence, MotiView } from 'moti';
import { Ionicons } from '@expo/vector-icons';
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
  const [showAdmin, setShowAdmin] = useState(false);
  const [adminSecret, setAdminSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD;

  const handleRegister = async () => {
    if (!fullName.trim() || !email.trim() || !password) return setError('Please fill in all fields.');
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    setLoading(true);
    setError('');
    try {
      await registerUser(email.trim(), password, fullName.trim(), showAdmin ? adminSecret : null);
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

      {/* Admin sign-up stays available but tucked away */}
      <Pressable onPress={() => setShowAdmin((s) => !s)} style={styles.adminToggle} accessibilityRole="button">
        <Ionicons name={showAdmin ? 'chevron-down' : 'chevron-forward'} size={14} color={colors.inkSoft} />
        <Text style={styles.adminToggleText}>I have an admin code</Text>
      </Pressable>
      <AnimatePresence>
        {showAdmin && (
          <MotiView from={{ opacity: 0, translateY: -6 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0 }}>
            <Input label="Admin code" icon="key-outline" placeholder="Code from your administrator" value={adminSecret} onChangeText={setAdminSecret} secureTextEntry />
          </MotiView>
        )}
      </AnimatePresence>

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
  adminToggle: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, alignSelf: 'flex-start' },
  adminToggleText: { color: colors.inkSoft, fontSize: 13, fontWeight: '600', marginLeft: 4 },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 22, flexWrap: 'wrap' },
  footerText: { color: colors.inkSoft, fontSize: 14 },
  footerLink: { color: colors.accentDeep, fontSize: 14, fontWeight: '800' },
});
