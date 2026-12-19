// Marketing photos, rendered in Blender (Blender/make_scenes.py -> Blender/renders -> assets/images).
// Each has a small (phones) and large (wide/retina) JPEG, its aspect, where the subject is,
// and its average colour so the first paint already matches the photo.
export const photos = {
  desk: {
    sources: {
      small: require('../../assets/images/hero-desk-1200.jpg'),
      large: require('../../assets/images/hero-desk-2400.jpg'),
    },
    smallWidth: 1200,
    aspect: 2,                 // 2400 x 1200
    focus: { x: 0.6, y: 0.5 }, // the book stack
    tint: '#3A2A1D',
  },
  shelf: {
    sources: {
      small: require('../../assets/images/auth-shelf-600.jpg'),
      large: require('../../assets/images/auth-shelf-1200.jpg'),
    },
    smallWidth: 600,
    aspect: 0.75,              // 1200 x 1600
    focus: { x: 0.5, y: 0.5 },
    tint: '#45342A',
  },
};
