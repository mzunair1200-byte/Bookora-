import React, { useState } from 'react';
import { View, Image, StyleSheet, PixelRatio } from 'react-native';
import { MotiView } from 'moti';
import { Easing } from 'react-native-reanimated';
import { easeOut } from '../theme';

/**
 * A full-bleed photo that covers its box while keeping a chosen focal point in view
 * (like CSS `object-position`, which React Native doesn't have).
 *
 *   sources  { small, large }   required images
 *   smallWidth  pixel width of the small file; the large one is used once the box needs more
 *               pixels than that (box width x screen density), so photos never look soft
 *   aspect   width / height of the image file
 *   focus    { x, y } 0..1, the point of the image that should stay visible (e.g. the subject)
 *   tint     colour shown before the image loads; pick the photo's average colour so the
 *            first frame already looks right and nothing flashes or shifts
 *
 * Children render on top (scrims, text).
 */
export default function Photo({ sources, smallWidth, aspect, focus = { x: 0.5, y: 0.5 }, tint = '#1A1410', style, children }) {
  const [box, setBox] = useState(null);
  const [ready, setReady] = useState(false);

  let frame = null;
  if (box) {
    // Cover: scale so the image fills the box in both directions
    const scale = Math.max(box.w / aspect, box.h);
    const w = scale * aspect;
    const h = scale;
    // Put the focal point at the box centre, then clamp so no edge shows
    const left = Math.min(0, Math.max(box.w - w, box.w / 2 - focus.x * w));
    const top = Math.min(0, Math.max(box.h - h, box.h / 2 - focus.y * h));
    frame = { position: 'absolute', width: w, height: h, left, top };
  }
  // Size the *rendered* image (it overflows the box when cropping), not the box
  const big = frame && frame.width * PixelRatio.get() > smallWidth;

  return (
    <View
      style={[styles.wrap, { backgroundColor: tint }, style]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {frame && (
        <MotiView
          style={StyleSheet.absoluteFill}
          animate={{ opacity: ready ? 1 : 0 }}
          transition={{ type: 'timing', duration: 360, easing: Easing.bezier(...easeOut) }}
        >
          <Image
            source={big ? sources.large : sources.small}
            style={frame}
            resizeMode="cover"
            onLoad={() => setReady(true)}
            accessibilityIgnoresInvertColors
          />
        </MotiView>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
});
