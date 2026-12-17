// Wall-clock anchor of the last simulation tick, used by canvas/WebGL
// animations to interpolate smoothly between the 5 Hz state updates.

export const clock = {
  lastTickWall: typeof performance !== 'undefined' ? performance.now() : 0,
  simTimeAtTick: Date.now(),
  running: false,
  speed: 1,
}

/** Interpolated simulation time (ms epoch) for animation frames. */
export function simNow(): number {
  if (!clock.running) return clock.simTimeAtTick
  const dt = Math.min(400, performance.now() - clock.lastTickWall)
  return clock.simTimeAtTick + dt * clock.speed
}
