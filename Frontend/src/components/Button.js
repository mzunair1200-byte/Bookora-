import React from 'react';
import { Text, StyleSheet, ActivityIndicator, View } from 'react-native';
import { MotiPressable } from 'moti/interactions';
import { colors, radius, spring } from '../theme';

/**
 * Themed pill button. type: 'primary' (ink), 'accent' (vermilion) or 'secondary' (outline).
 * Same props as before (title, onPress, loading, type, style), so existing screens keep working.
 */
export default function Button({ title, onPress, loading, disabled, type = 'primary', style, icon }) {
  const off = loading || disabled;
  const look = LOOKS[type] || LOOKS.primary;

  return (
    <View style={style}>
      <MotiPressable
        onPress={off ? undefined : onPress}
        disabled={off}
        animate={({ pressed, hovered }) => {
          'worklet';
          return { scale: pressed ? 0.97 : hovered ? 1.01 : 1, opacity: off ? 0.6 : 1 };
        }}
        transition={spring}
        style={[styles.button, look.button]}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ disabled: off, busy: !!loading }}
      >
        {loading ? (
          <ActivityIndicator color={look.text.color} />
        ) : (
          <View style={styles.row}>
            {icon}
            <Text style={[styles.text, look.text, icon && { marginLeft: 8 }]}>{title}</Text>
          </View>
        )}
      </MotiPressable>
    </View>
  );
}

const LOOKS = {
  primary: { button: { backgroundColor: colors.ink }, text: { color: '#fff' } },
  accent: { button: { backgroundColor: colors.accentDeep }, text: { color: '#fff' } },
  secondary: { button: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: colors.line }, text: { color: colors.ink } },
};

const styles = StyleSheet.create({
  button: { borderRadius: radius.pill, height: 52, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  text: { fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
});
