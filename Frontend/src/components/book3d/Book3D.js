import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Canvas } from './fiber';
import BookScene from './BookScene';

/**
 * A floating 3D book (React Three Fiber). Same component on phone (expo-gl) and web.
 * `color`/`accent` usually come from coverFor(book) so the 3D book matches its cover.
 */
export default function Book3D({ color, accent, coverUrl, style }) {
  return (
    <View style={[styles.wrap, style]} pointerEvents="none">
      <Canvas camera={{ position: [0, 0, 4.2], fov: 40 }} gl={{ antialias: true }} style={StyleSheet.absoluteFill}>
        <BookScene color={color} accent={accent} coverUrl={coverUrl} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
});
