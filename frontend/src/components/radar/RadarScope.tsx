// Plan-position-indicator style radar display drawn on a canvas. Blips are
// refreshed when the sweep passes their bearing and fade until the next pass,
// like a phosphor screen. All returns are synthetic simulation contacts.

import { useEffect, useRef } from 'react'
import { simNow } from '../../store/clock'
import { useSim } from '../../store/useSim'
import { PERIMETER } from '../../sim/world'
import type { RadarContact } from '../../types'

const KIND_COLOR: Record<string, string> = {
  radar_unknown_moving: '#FF6A00',
  radar_vehicle_like: '#00D9FF',
  radar_env_interference: '#00a888',
  radar_fault: '#d28e05',
}

function bearingOf(dx: number, dy: number) {
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
}

export function RadarScope({ selected, onSelect, labels }: { selected?: string | null; onSelect?: (trackId: string | null) => void; labels: { standby: string; degraded: string; offline: string } }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const hitboxes = useRef<{ id: string; x: number; y: number }[]>([])

  useEffect(() => {
    const canvas = canvasRef.current!
    const wrap = wrapRef.current!
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let size = 400
    const resize = () => {
      const r = wrap.getBoundingClientRect()
      size = Math.max(240, Math.min(r.width, r.height))
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = size * dpr
      canvas.height = size * dpr
      canvas.style.width = `${size}px`
      canvas.style.height = `${size}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()

    const draw = () => {
      // Canvas text inherits the page direction; the instrument overlays are
      // always laid out left-to-right, also in the Arabic UI.
      ctx.direction = 'ltr'
      raf = requestAnimationFrame(draw)
      const s = useSim.getState()
      const radar = s.radar
      const now = simNow()
      const cx = size / 2
      const cy = size / 2
      const R = size / 2 - 26
      const k = R / radar.range
      const toXY = (x: number, y: number) => [cx + (x - radar.x) * k, cy - (y - radar.y) * k] as const
      const active = radar.enabled && radar.status !== 'offline'
      const sweep = ((now - s.sessionStartedAt) / (radar.periodS * 1000)) * 360

      ctx.clearRect(0, 0, size, size)
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R)
      bg.addColorStop(0, '#0d1a24')
      bg.addColorStop(1, '#060b11')
      ctx.fillStyle = bg
      ctx.beginPath()
      ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.fill()

      // range rings + labels
      ctx.font = '10px IBM Plex Mono, monospace'
      ctx.textAlign = 'left'
      for (let i = 1; i <= 4; i++) {
        const rr = (R * i) / 4
        ctx.strokeStyle = i === 4 ? 'rgba(0,217,255,0.45)' : 'rgba(0,217,255,0.16)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.arc(cx, cy, rr, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(139,151,168,0.85)'
        ctx.fillText(`${Math.round((radar.range * i) / 4)} m`, cx + 4, cy - rr + 12)
      }
      // bearing ticks
      for (let b = 0; b < 360; b += 5) {
        const a = ((b - 90) * Math.PI) / 180
        const len = b % 30 === 0 ? 10 : b % 10 === 0 ? 6 : 3
        ctx.strokeStyle = b % 30 === 0 ? 'rgba(0,217,255,0.6)' : 'rgba(0,217,255,0.3)'
        ctx.beginPath()
        ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
        ctx.lineTo(cx + Math.cos(a) * (R - len), cy + Math.sin(a) * (R - len))
        ctx.stroke()
        if (b % 30 === 0) {
          ctx.fillStyle = 'rgba(245,247,250,0.75)'
          ctx.textAlign = 'center'
          ctx.fillText(String(b).padStart(3, '0'), cx + Math.cos(a) * (R + 13), cy + Math.sin(a) * (R + 13) + 3)
        }
      }
      // crosshair
      ctx.strokeStyle = 'rgba(0,217,255,0.1)'
      ctx.beginPath()
      ctx.moveTo(cx - R, cy)
      ctx.lineTo(cx + R, cy)
      ctx.moveTo(cx, cy - R)
      ctx.lineTo(cx, cy + R)
      ctx.stroke()

      // site perimeter
      ctx.strokeStyle = 'rgba(255,106,0,0.55)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      PERIMETER.forEach((p, i) => {
        const [x, y] = toXY(p.x, p.y)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.closePath()
      ctx.stroke()

      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, R, 0, Math.PI * 2)
      ctx.clip()

      if (active) {
        // sweep trail (conic gradient)
        const a0 = ((sweep - 90) * Math.PI) / 180
        if ('createConicGradient' in ctx) {
          const g = ctx.createConicGradient(a0 - (50 * Math.PI) / 180, cx, cy)
          g.addColorStop(0, 'rgba(0,217,255,0)')
          g.addColorStop(50 / 360, 'rgba(0,217,255,0.22)')
          g.addColorStop(50 / 360 + 0.0001, 'rgba(0,217,255,0)')
          g.addColorStop(1, 'rgba(0,217,255,0)')
          ctx.fillStyle = g
          ctx.beginPath()
          ctx.moveTo(cx, cy)
          ctx.arc(cx, cy, R, a0 - (50 * Math.PI) / 180, a0)
          ctx.closePath()
          ctx.fill()
        }
        ctx.strokeStyle = 'rgba(0,217,255,0.95)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R)
        ctx.stroke()

        // degraded: speckle noise
        if (radar.status === 'degraded' || now < s.radarDropoutUntil) {
          ctx.fillStyle = 'rgba(210,142,5,0.35)'
          for (let i = 0; i < 90; i++) {
            const rr = Math.random() * R
            const aa = a0 - Math.random() * 1.2
            ctx.fillRect(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr, 2, 2)
          }
        }

        // contacts
        const dtS = (now - s.simTime) / 1000
        const boxes: { id: string; x: number; y: number }[] = []
        const sweepMod = ((sweep % 360) + 360) % 360
        radar.contacts.forEach((c: RadarContact) => {
          const x = c.x + c.vx * dtS
          const y = c.y + c.vy * dtS
          const b = bearingOf(x - radar.x, y - radar.y)
          const since = (sweepMod - b + 360) % 360
          // only shown once the sweep has painted it after spawn
          const paintedAge = (since / 360) * radar.periodS * 1000
          if (now - c.spawnedAt < paintedAge) return
          const bright = Math.max(0.12, 1 - since / 360)
          const [px, py] = toXY(x, y)
          const col = KIND_COLOR[c.kind] ?? '#00D9FF'
          if (c.kind === 'radar_fault') {
            ctx.strokeStyle = col
            ctx.globalAlpha = bright * 0.7
            ctx.lineWidth = 2
            const a = ((b - 90) * Math.PI) / 180
            ctx.beginPath()
            ctx.moveTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20)
            ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R)
            ctx.stroke()
            ctx.globalAlpha = 1
            boxes.push({ id: c.id, x: px, y: py })
            return
          }
          const r = c.kind === 'radar_env_interference' ? 2.2 : 3 + Math.min(3, c.size * 0.6)
          ctx.globalAlpha = bright
          ctx.fillStyle = col
          ctx.shadowColor = col
          ctx.shadowBlur = 10 * bright
          ctx.beginPath()
          ctx.arc(px, py, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.shadowBlur = 0
          // velocity leader (30 s projection)
          if (c.kind !== 'radar_env_interference' && Math.hypot(c.vx, c.vy) > 0.3) {
            const [qx, qy] = toXY(x + c.vx * 30, y + c.vy * 30)
            ctx.strokeStyle = col
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(px, py)
            ctx.lineTo(qx, qy)
            ctx.stroke()
          }
          if (c.kind !== 'radar_env_interference' && bright > 0.25) {
            ctx.fillStyle = 'rgba(245,247,250,0.85)'
            ctx.font = '10px IBM Plex Mono, monospace'
            ctx.textAlign = 'left'
            ctx.fillText(c.id, px + 7, py - 6)
          }
          ctx.globalAlpha = 1
          if (selectedRef.current === c.id) {
            ctx.strokeStyle = '#F5F7FA'
            ctx.lineWidth = 1.5
            ctx.strokeRect(px - 9, py - 9, 18, 18)
          }
          boxes.push({ id: c.id, x: px, y: py })
        })
        hitboxes.current = boxes
      } else {
        hitboxes.current = []
      }
      ctx.restore()

      // radar site marker
      ctx.fillStyle = '#F5F7FA'
      ctx.beginPath()
      ctx.arc(cx, cy, 3, 0, Math.PI * 2)
      ctx.fill()

      if (!active || radar.status === 'degraded') {
        ctx.fillStyle = 'rgba(8,11,18,0.55)'
        if (!active) {
          ctx.beginPath()
          ctx.arc(cx, cy, R, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.font = '600 15px IBM Plex Sans Condensed, IBM Plex Sans Arabic, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillStyle = !radar.enabled ? '#8B97A8' : radar.status === 'offline' ? '#EF4444' : '#F59E0B'
        ctx.fillText(!radar.enabled ? labels.standby : radar.status === 'offline' ? labels.offline : labels.degraded, cx, cy + R / 2)
      }
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [labels.degraded, labels.offline, labels.standby])

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    let best: string | null = null
    let bd = 14
    for (const h of hitboxes.current) {
      const d = Math.hypot(h.x - x, h.y - y)
      if (d < bd) {
        bd = d
        best = h.id
      }
    }
    onSelect?.(best)
  }

  return (
    <div ref={wrapRef} className="grid h-full min-h-[300px] w-full place-items-center">
      <canvas ref={canvasRef} onClick={onClick} className="cursor-crosshair" role="img" aria-label="Radar plan position indicator (synthetic)" />
    </div>
  )
}
