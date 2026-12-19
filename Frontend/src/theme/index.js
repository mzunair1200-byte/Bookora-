// Design tokens. Pinterest-inspired: warm paper background, ink text, one bold accent,
// generous rounding, content (covers) carries the color, chrome stays quiet.
export const colors = {
  paper: '#F6F3EE',      // app background
  card: '#FFFFFF',
  ink: '#1B1A17',        // primary text / dark surfaces
  inkSoft: '#5E5A52',    // secondary text
  inkMuted: '#736E64',   // tertiary text, placeholders (>= 4.5:1 on paper and white)
  line: '#E7E2D9',       // hairlines, input borders
  accent: '#E4572E',     // primary action (vermilion)
  // Deeper vermilion for small text on light surfaces and fills under white text (>= 4.5:1).
  // `accent` is for decoration, icons and large shapes only.
  accentDeep: '#B83C17',
  accentSoft: '#FBE4DC',
  success: '#256B4C',
  successSoft: '#E3F0E8',
  warning: '#9C4614',
  warningSoft: '#FBEBDD',
};

// Fixed-width digits so prices and counts don't jiggle their neighbours when they change
export const tabular = { fontVariant: ['tabular-nums'] };

// Curves from the polish rules: ease-out for things entering/leaving, quick for presses
export const easeOut = [0.32, 0.72, 0, 1];
export const money = (n) => `$${Number(n || 0).toFixed(2)}`;

export const radius = { sm: 12, md: 18, lg: 24, xl: 32, pill: 999 };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const type = {
  display: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, color: colors.ink },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4, color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.inkSoft },
  label: { fontSize: 13, fontWeight: '600', color: colors.inkSoft },
};

export const shadow = {
  // soft, low shadow like Pinterest pins
  card: {
    shadowColor: '#1B1A17',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
};

// Spring used for most Moti transitions, so motion feels consistent app-wide
export const spring = { type: 'spring', damping: 18, stiffness: 180, mass: 0.9 };
