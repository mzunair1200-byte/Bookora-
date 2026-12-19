import React, { useState } from 'react';
import { TextInput, StyleSheet, View, Text, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../theme';

/**
 * Themed text field: label, animated focus ring, optional leading icon, optional hint/error,
 * and a show/hide toggle for password fields (secureTextEntry).
 */
export default function Input({ label, icon, error, hint, secureTextEntry, style, ...props }) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureTextEntry);

  const ring = error ? colors.accent : focused ? colors.ink : colors.line;

  return (
    <View style={[styles.container, style]}>
      {!!label && <Text style={styles.label}>{label}</Text>}
      <View style={[styles.field, { borderColor: ring, backgroundColor: focused ? colors.card : '#FBFAF7' }, Platform.OS === 'web' && styles.fieldWeb]}>
        {!!icon && <Ionicons name={icon} size={18} color={focused ? colors.ink : colors.inkMuted} style={styles.icon} />}
        <TextInput
          style={styles.input}
          placeholderTextColor={colors.inkMuted}
          secureTextEntry={hidden}
          {...props}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          accessibilityLabel={props.accessibilityLabel || label}
        />
        {secureTextEntry && (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={hidden ? `Show ${label || 'password'}` : `Hide ${label || 'password'}`}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={18} color={colors.inkMuted} />
          </Pressable>
        )}
      </View>
      {!!(error || hint) && <Text style={[styles.hint, error && styles.error]}>{error || hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 7 },
  field: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: radius.sm,
    paddingHorizontal: 14, height: 50,
  },
  fieldWeb: { transitionProperty: 'border-color, background-color', transitionDuration: '160ms', transitionTimingFunction: 'ease-out' },
  icon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, color: colors.ink, height: '100%', outlineStyle: 'none' },
  hint: { fontSize: 12, color: colors.inkMuted, marginTop: 6 },
  error: { color: colors.accentDeep, fontWeight: '600' },
});
