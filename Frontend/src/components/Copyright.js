import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { colors, space } from '../theme';

export const COPYRIGHT = `© ${new Date().getFullYear()} Muhammad Zunair. All rights reserved.`;

export default function Copyright({ style }) {
  return <Text style={[styles.text, style]}>{COPYRIGHT}</Text>;
}

const styles = StyleSheet.create({
  text: { color: colors.inkMuted, fontSize: 12, textAlign: 'center', marginTop: space.lg },
});
