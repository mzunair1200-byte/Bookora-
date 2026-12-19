// Generated book covers. The API has no cover images, so each book gets a stable
// palette + layout + height derived from its title. Same book -> same cover everywhere
// (grid pin, detail screen, 3D model color).

// [background, text, accent] - muted, bookish palettes
const PALETTES = [
  ['#1F3A5F', '#F4EFE6', '#E4572E'], // navy
  ['#2F5D50', '#F1EBDD', '#E9C46A'], // forest
  ['#E9C46A', '#1B1A17', '#2F5D50'], // mustard
  ['#7A3B45', '#F6E7E1', '#F2A65A'], // plum
  ['#D8CFC0', '#1B1A17', '#E4572E'], // linen
  ['#264653', '#E9F1EF', '#2A9D8F'], // deep teal
  ['#E4572E', '#FFF4EC', '#1B1A17'], // vermilion
  ['#5B4B8A', '#F1ECFA', '#F4B860'], // violet
  ['#B7C9B0', '#1B1A17', '#7A3B45'], // sage
  ['#1B1A17', '#F6F3EE', '#E9C46A'], // ink
];

const LAYOUTS = ['band', 'circle', 'stripes', 'plain'];
// Height = width * ratio. Varied ratios give the masonry grid its Pinterest rhythm.
const RATIOS = [1.32, 1.5, 1.42, 1.62, 1.38];

function hash(str = '') {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // murmur3 finalizer: spreads the bits so similar titles don't share palette/layout
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function coverFor(book) {
  const h = hash(`${book?.title}|${book?.author}`);
  const [bg, fg, accent] = PALETTES[h % PALETTES.length];
  return {
    bg, fg, accent,
    layout: LAYOUTS[Math.floor(h / PALETTES.length) % LAYOUTS.length],
    ratio: RATIOS[Math.floor(h / (PALETTES.length * LAYOUTS.length)) % RATIOS.length],
  };
}
