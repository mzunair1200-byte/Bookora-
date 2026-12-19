import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Animated, {
  Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { colors, easeOut } from '../theme';

/**
 * Every screen fades and rises in when you arrive, including on the way back.
 * (The native stack has no transitions on web, so pages would otherwise just swap.)
 */
export default function PageEnter({ children }) {
  const focused = useIsFocused();
  const still = useReducedMotion();
  const shown = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still || !focused) {
      shown.value = still ? 1 : 0; // reset while hidden, so the next visit animates again
      return;
    }
    shown.value = withTiming(1, { duration: 420, easing: Easing.bezier(...easeOut) });
  }, [focused, still, shown]);

  const style = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * 28 }],
  }));

  return <Animated.View style={[styles.page, style]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: colors.paper } });
