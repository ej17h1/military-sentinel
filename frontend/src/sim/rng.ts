// Seeded pseudo-random generator (mulberry32) so a simulation run is reproducible
// from its seed. The 32-bit state is stored in the simulation state.

export interface Rng {
  next(): number
  normal(mean: number, std: number): number
  int(min: number, maxInclusive: number): number
  pick<T>(items: readonly T[]): T
  weighted<K extends string>(weights: Partial<Record<K, number>>): K
  poisson(lambda: number): number
  getState(): number
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0
  let spare: number | null = null
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const rng: Rng = {
    next,
    normal(mean, std) {
      if (std === 0) return mean
      if (spare !== null) {
        const s = spare
        spare = null
        return mean + std * s
      }
      let u = 0
      let v = 0
      while (u === 0) u = next()
      while (v === 0) v = next()
      const mag = Math.sqrt(-2 * Math.log(u))
      spare = mag * Math.sin(2 * Math.PI * v)
      return mean + std * mag * Math.cos(2 * Math.PI * v)
    },
    int(min, maxInclusive) {
      return min + Math.floor(next() * (maxInclusive - min + 1))
    },
    pick(items) {
      return items[Math.floor(next() * items.length)]
    },
    weighted(weights) {
      const entries = Object.entries(weights) as [string, number][]
      const total = entries.reduce((a, [, w]) => a + (w || 0), 0)
      let r = next() * total
      for (const [k, w] of entries) {
        r -= w || 0
        if (r <= 0) return k as never
      }
      return entries[entries.length - 1][0] as never
    },
    poisson(lambda) {
      if (lambda <= 0) return 0
      const L = Math.exp(-lambda)
      let k = 0
      let p = 1
      do {
        k++
        p *= next()
      } while (p > L && k < 50)
      return k - 1
    },
    getState: () => state,
  }
  return rng
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
