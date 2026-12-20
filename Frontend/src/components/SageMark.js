import React from 'react';
import { Image } from 'react-native';

/** Bookora Sage's logo. Edit assets/images/sage.svg, then re-export sage.png at 256px. */
export default function SageMark({ size = 28, style }) {
  return (
    <Image
      source={require('../../assets/images/sage.png')}
      style={[{ width: size, height: size }, style]}
      accessibilityIgnoresInvertColors
    />
  );
}
