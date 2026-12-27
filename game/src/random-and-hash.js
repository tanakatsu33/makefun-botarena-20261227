// Seeded pseudo-random numbers and short content hashes. Everything here is pure and
// deterministic: the same input always gives the same output, in every browser and in Node.

/** mulberry32: a tiny 32-bit PRNG. Returns a function giving floats in [0, 1). */
export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole number in [min, max], both ends included, drawn from a createSeededRandom function. */
export function randomIntInclusive(nextRandom, min, max) {
  return min + Math.floor(nextRandom() * (max - min + 1));
}

/** FNV-1a 32-bit hash of a string (UTF-16 code units folded to bytes), as an unsigned integer. */
export function fnv1aHash32(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    hash ^= code & 0xff;
    hash = Math.imul(hash, 0x01000193);
    hash ^= code >>> 8;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** An 8-digit lowercase hex rendering of a 32-bit unsigned integer. */
export function toHex8(value) {
  return (value >>> 0).toString(16).padStart(8, '0');
}

/** JSON with object keys sorted at every depth: one spelling per value, so hashes are stable. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

/** Parses a seed typed by a person: a whole number 0..4294967295, anything else is null. */
export function parseSeed(text) {
  const trimmed = String(text ?? '').trim();
  if (!/^\d{1,10}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= 0xffffffff ? value : null;
}

/** The i-th seed of a seed set that starts at baseSeed (seed sets for leagues and comparisons). */
export function seedSetMember(baseSeed, index) {
  return (baseSeed + index * 7919) >>> 0;
}
