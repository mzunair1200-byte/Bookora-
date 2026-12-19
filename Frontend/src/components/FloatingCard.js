import React, { useEffect } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming,
} from 'react-native-reanimated';
import { radius, spring } from '../theme';

const PERSPECTIVE = 1400;
const DEPTH = 10; // thickness of the slab, so a tilt shows an edge instead of a flat sheet

/**
 * Makes its child behave like a solid object hanging in the air: it bobs and sways on its own,
 * leans towards the mouse on web, and its shadow on the page tightens and fades as it rises.
 * Holds still for people who asked for reduced motion.
 */
export default function FloatingCard({ children, style }) {
  const still = useReducedMotion();
  const bob = useSharedValue(0); // 0 low .. 1 high
  const sway = useSharedValue(0); // -1 .. 1, on a different period so the loop never looks mechanical
  const px = useSharedValue(0); // pointer, -1 .. 1 from the centre
  const py = useSharedValue(0);

  useEffect(() => {
    if (still) return;
    const loop = (duration) => withRepeat(
      withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true,
    );
    bob.value = loop(3200);
    sway.value = -1;
    sway.value = loop(4700);
  }, [still, bob, sway]);

  const lean = (x, y) => {
    px.value = withSpring(x, spring);
    py.value = withSpring(y, spring);
  };
  const pointer = Platform.OS === 'web' && !still ? {
    onPointerMove: (e) => {
      if (e.nativeEvent.pointerType === 'touch') return;
      const box = e.currentTarget.getBoundingClientRect();
      lean(
        ((e.nativeEvent.clientX - box.left) / box.width) * 2 - 1,
        ((e.nativeEvent.clientY - box.top) / box.height) * 2 - 1,
      );
    },
    onPointerLeave: () => lean(0, 0),
  } : {};

  const body = useAnimatedStyle(() => ({
    transform: [
      { perspective: PERSPECTIVE },
      { translateY: still ? 0 : 4 - bob.value * 12 },
      { rotateX: `${still ? 0 : 1.2 - bob.value * 2.4 - py.value * 4}deg` },
      { rotateY: `${still ? 0 : sway.value * 2 + px.value * 5}deg` },
    ],
  }));
  const shadow = useAnimatedStyle(() => ({
    opacity: 0.9 - bob.value * 0.4,
    transform: [{ scaleX: 1 - bob.value * 0.05 }],
  }));

  return (
    // The outer view never moves, so the mouse can't slide off the card as it tilts
    <View style={style} {...pointer}>
      <Animated.View pointerEvents="none" style={[styles.shadow, shadow]} />
      <Animated.View style={body}>
        <View pointerEvents="none" style={styles.edge} />
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { ...StyleSheet.absoluteFillObject, top: DEPTH, bottom: -DEPTH, borderRadius: radius.xl, backgroundColor: '#3B2A20' },
  shadow: {
    position: 'absolute', left: 48, right: 48, bottom: -DEPTH, height: 40, borderRadius: radius.xl,
    backgroundColor: '#3B2A20',
    shadowColor: '#3B2A20', shadowOpacity: 0.55, shadowRadius: 28, shadowOffset: { width: 0, height: 18 }, elevation: 12,
  },
});
