// Deterministic pseudo-random utilities.
// Seeded so the initial dataset is stable across reloads (good for demos
// and screenshots). The live simulation tick uses an unseeded path.

/** mulberry32 — small, fast, deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Rng {
  next(): number
  range(min: number, max: number): number
  int(min: number, max: number): number
  pick<T>(arr: readonly T[]): T
  bool(p: number): boolean
  /** approx. standard normal via central limit */
  gauss(mean?: number, sd?: number): number
}

export function makeRng(seed: number): Rng {
  const r = mulberry32(seed)
  const api: Rng = {
    next: r,
    range: (min, max) => min + r() * (max - min),
    int: (min, max) => Math.floor(min + r() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    bool: (p) => r() < p,
    gauss: (mean = 0, sd = 1) => {
      let s = 0
      for (let i = 0; i < 6; i++) s += r()
      return mean + (s - 3) * (sd / 1.2247)
    },
  }
  return api
}

export const MINUTE = 60_000
