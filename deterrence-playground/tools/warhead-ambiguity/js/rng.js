// Seeded random numbers for the watch-shift game (same generator as tools/four-capitals/js/rng.js), so a shift
// replays exactly from its seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRng(seed) {
  const u = mulberry32((Math.imul(seed, 2654435761) ^ 40503) >>> 0);
  for (let i = 0; i < 4; i++) u();
  const pick = w => { let x = u() * w.reduce((s, v) => s + v, 0); for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; } return w.length - 1; };
  const int = (lo, hi) => lo + Math.floor(u() * (hi - lo + 1));
  return { u, pick, int };
}
