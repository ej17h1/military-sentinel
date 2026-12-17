// Synthetic camera view. This is NOT a video stream: it is a procedural
// low-light scene drawn on a canvas, driven by the camera's current simulated
// activity (person / vehicle / unknown / environmental / fault) and weather.

import { useEffect, useRef } from 'react'
import { simNow } from '../../store/clock'
import { useSim } from '../../store/useSim'
import { fmtDateTime } from '../../lib/format'
import { CATEGORY_COLOR } from '../../lib/colors'

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let noiseTile: HTMLCanvasElement | null = null
function getNoise() {
  if (noiseTile) return noiseTile
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 120
  const g = c.getContext('2d')!
  const img = g.createImageData(160, 120)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255
    img.data[i] = v * 0.8
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  noiseTile = c
  return c
}

export interface FeedLabels {
  noSignal: string
  degraded: string
  synthetic: string
  noActivity: string
  sub: Record<string, string>
  cat: Record<string, string>
}

export function CameraFeed({ cameraId, large, labels }: { cameraId: string; large?: boolean; labels: FeedLabels }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const labelsRef = useRef(labels)
  labelsRef.current = labels
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    let raf = 0
    let last = 0
    let w = 320
    let h = 180
    const resize = () => {
      const r = canvas.getBoundingClientRect()
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = Math.max(160, r.width)
      h = Math.max(90, r.height)
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    resize()
    const camSeed = cameraId.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7)
    const staticRng = mulberry(camSeed)
    const props = Array.from({ length: 7 }, () => ({ x: staticRng(), kind: staticRng() < 0.5 ? 'tree' : 'post', s: 0.6 + staticRng() * 0.8 }))

    const draw = (ts: number) => {
      // Canvas text inherits the page direction; the instrument overlays are
      // always laid out left-to-right, also in the Arabic UI.
      ctx.direction = 'ltr'
      raf = requestAnimationFrame(draw)
      if (ts - last < (large ? 33 : 50)) return
      last = ts
      const L = labelsRef.current
      const st = useSim.getState()
      const cam = st.cameras.find((c) => c.id === cameraId)
      if (!cam) return
      const now = simNow()
      const env = st.environment
      const horizon = h * 0.42

      // sky + ground (low-light monochrome)
      const sky = ctx.createLinearGradient(0, 0, 0, horizon)
      sky.addColorStop(0, '#0a1417')
      sky.addColorStop(1, '#16262a')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, horizon)
      const ground = ctx.createLinearGradient(0, horizon, 0, h)
      ground.addColorStop(0, '#1b2b2c')
      ground.addColorStop(1, '#0d1718')
      ctx.fillStyle = ground
      ctx.fillRect(0, horizon, w, h - horizon)

      // perspective grid
      ctx.strokeStyle = 'rgba(120,190,190,0.08)'
      ctx.lineWidth = 1
      for (let i = -6; i <= 6; i++) {
        ctx.beginPath()
        ctx.moveTo(w / 2 + i * 8, horizon)
        ctx.lineTo(w / 2 + i * w * 0.18, h)
        ctx.stroke()
      }
      for (let k = 1; k < 7; k++) {
        const y = horizon + (h - horizon) * Math.pow(k / 7, 1.8)
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      // static props (fence posts, trees) with wind sway
      const sway = Math.sin(now / 600) * env.windMps * 0.25
      for (const p of props) {
        const x = p.x * w
        const base = horizon + 6
        if (p.kind === 'tree') {
          ctx.fillStyle = '#0f1c1c'
          ctx.beginPath()
          ctx.ellipse(x + sway * p.s, base - 16 * p.s, 9 * p.s, 15 * p.s, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillRect(x - 1, base - 4 * p.s, 2, 6 * p.s)
        } else {
          ctx.fillStyle = 'rgba(160,200,200,0.25)'
          ctx.fillRect(x, base - 14 * p.s, 2, 14 * p.s)
        }
      }
      ctx.strokeStyle = 'rgba(160,200,200,0.22)'
      ctx.beginPath()
      ctx.moveTo(0, horizon + 2)
      ctx.lineTo(w, horizon + 2)
      ctx.stroke()

      const act = cam.activity
      const t = act ? (now - act.startedAt) / 1000 : 0
      const scale = h / 180

      // objects
      if (act && cam.status !== 'offline') {
        const r = mulberry(act.seed)
        const n = act.objects
        for (let i = 0; i < n; i++) {
          const depth = 0.25 + r() * 0.7
          const dir = r() < 0.5 ? -1 : 1
          const speed = (act.kind === 'cam_vehicle' ? 28 : act.kind === 'cam_unknown' ? 9 : 12) * (0.6 + r() * 0.8) * scale
          const x0 = r() * w
          let x = (x0 + dir * speed * t) % (w + 80)
          if (x < -40) x += w + 80
          const y = horizon + (h - horizon) * depth
          const s = (0.4 + depth * 1.1) * scale
          let bx = 0
          let by = 0
          let bw = 0
          let bh = 0
          if (act.kind === 'cam_person') {
            const bob = Math.sin(t * 7 + i) * 1.2 * s
            ctx.fillStyle = '#d7f0ee'
            ctx.beginPath()
            ctx.arc(x, y - 26 * s + bob, 3.4 * s, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillRect(x - 3 * s, y - 22 * s + bob, 6 * s, 13 * s)
            ctx.fillRect(x - 2.6 * s, y - 9 * s, 2 * s, 9 * s)
            ctx.fillRect(x + 0.6 * s, y - 9 * s, 2 * s, 9 * s)
            bx = x - 7 * s
            by = y - 32 * s
            bw = 14 * s
            bh = 33 * s
          } else if (act.kind === 'cam_vehicle') {
            ctx.fillStyle = '#c9e4e2'
            ctx.fillRect(x - 16 * s, y - 11 * s, 32 * s, 8 * s)
            ctx.fillRect(x - 9 * s, y - 17 * s, 16 * s, 7 * s)
            ctx.fillStyle = '#0a1214'
            ctx.beginPath()
            ctx.arc(x - 9 * s, y - 2.5 * s, 3 * s, 0, Math.PI * 2)
            ctx.arc(x + 9 * s, y - 2.5 * s, 3 * s, 0, Math.PI * 2)
            ctx.fill()
            bx = x - 19 * s
            by = y - 20 * s
            bw = 38 * s
            bh = 21 * s
          } else if (act.kind === 'cam_unknown') {
            const jx = x + Math.sin(t * 2.3 + i) * 6 * s
            const g = ctx.createRadialGradient(jx, y - 10 * s, 1, jx, y - 10 * s, 13 * s)
            g.addColorStop(0, 'rgba(225,245,240,0.85)')
            g.addColorStop(1, 'rgba(225,245,240,0)')
            ctx.fillStyle = g
            ctx.beginPath()
            ctx.arc(jx, y - 10 * s, 13 * s, 0, Math.PI * 2)
            ctx.fill()
            bx = jx - 12 * s
            by = y - 23 * s
            bw = 24 * s
            bh = 24 * s
          }
          if (bw) {
            ctx.strokeStyle = act.kind === 'cam_unknown' ? '#FF6A00' : '#00D9FF'
            ctx.lineWidth = 1.5
            ctx.strokeRect(bx, by, bw, bh)
            ctx.font = `${Math.max(9, 10 * scale)}px IBM Plex Mono, monospace`
            ctx.fillStyle = ctx.strokeStyle
            const txt = L.sub[act.kind] ?? ''
            const tw = ctx.measureText(txt).width
            const tx = Math.min(Math.max(4, bx), w - tw - 4)
            const ty = by - 3 < 14 ? by + bh + 12 : by - 3
            ctx.fillText(txt, tx, ty)
          }
        }
        if (act.kind === 'cam_environmental') {
          ctx.fillStyle = 'rgba(200,230,225,0.06)'
          for (let i = 0; i < 40; i++) {
            const px = (i * 97 + now / 7) % w
            const py = horizon + ((i * 53) % (h - horizon))
            ctx.fillRect(px, py, 18 * scale, 3 * scale)
          }
        }
      }

      // weather: rain streaks + fog
      const rain = Math.min(140, env.rainMmh * 6 + (act?.kind === 'cam_environmental' ? 40 : 0))
      if (rain > 1) {
        ctx.strokeStyle = 'rgba(190,225,230,0.28)'
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let i = 0; i < rain; i++) {
          const rx = (i * 73.3 + now * 0.35 * (1 + (i % 3))) % w
          const ry = (i * 41.7 + now * 0.6) % h
          ctx.moveTo(rx, ry)
          ctx.lineTo(rx - 2 - env.windMps * 0.2, ry + 9)
        }
        ctx.stroke()
      }
      const fog = Math.max(0, Math.min(0.55, (6 - env.visibilityKm) / 10))
      if (fog > 0) {
        ctx.fillStyle = `rgba(150,170,170,${fog})`
        ctx.fillRect(0, 0, w, h)
      }

      // sensor faults / offline
      const faulty = cam.status === 'offline' || act?.kind === 'cam_signal_fault' || cam.status === 'degraded'
      if (faulty) {
        const tile = getNoise()
        ctx.globalAlpha = cam.status === 'offline' ? 0.9 : act?.kind === 'cam_signal_fault' ? 0.45 : 0.18
        const ox = Math.random() * 160
        const oy = Math.random() * 120
        for (let x = -ox; x < w; x += 160) for (let y = -oy; y < h; y += 120) ctx.drawImage(tile, x, y)
        ctx.globalAlpha = 1
        if (cam.status !== 'offline') {
          const band = (now / 8) % h
          ctx.fillStyle = 'rgba(255,255,255,0.08)'
          ctx.fillRect(0, band, w, 10 * scale)
        }
      }

      // scanlines + vignette
      ctx.fillStyle = 'rgba(0,0,0,0.12)'
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1)
      const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.7)
      vg.addColorStop(0, 'rgba(0,0,0,0)')
      vg.addColorStop(1, 'rgba(0,0,0,0.55)')
      ctx.fillStyle = vg
      ctx.fillRect(0, 0, w, h)

      // on-screen display
      const fs = Math.max(9.5, 11 * Math.min(1.25, scale))
      ctx.font = `500 ${fs}px IBM Plex Mono, monospace`
      ctx.textAlign = 'left'
      ctx.fillStyle = 'rgba(245,247,250,0.92)'
      ctx.fillText(cam.id, 8, fs + 6)
      ctx.textAlign = 'right'
      ctx.fillText(fmtDateTime(now), w - 8, fs + 6)
      if (st.running && Math.floor(now / 700) % 2 === 0) {
        ctx.fillStyle = '#EF4444'
        ctx.beginPath()
        ctx.arc(w - 8 - ctx.measureText(fmtDateTime(now)).width - 10, fs + 2, 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.textAlign = 'left'
      if (cam.status === 'offline') {
        ctx.font = `600 ${fs * 1.5}px IBM Plex Sans Condensed, IBM Plex Sans Arabic, sans-serif`
        ctx.fillStyle = '#EF4444'
        ctx.textAlign = 'center'
        ctx.fillText(L.noSignal, w / 2, h / 2)
        ctx.textAlign = 'left'
      } else {
        const ev = act ? st.events.find((e) => e.id === act.eventId) : undefined
        const a = ev?.analysis
        ctx.font = `500 ${fs}px IBM Plex Mono, monospace`
        if (a) {
          ctx.fillStyle = CATEGORY_COLOR[a.category]
          ctx.fillRect(8, h - fs - 12, 4, fs + 4)
          ctx.fillStyle = 'rgba(245,247,250,0.95)'
          ctx.fillText(`AI ${L.cat[a.category]} ${(a.confidence * 100).toFixed(0)}%`, 16, h - 10)
        } else if (act) {
          ctx.fillStyle = 'rgba(245,247,250,0.8)'
          ctx.fillText(L.sub[act.kind] ?? '', 8, h - 10)
        } else {
          ctx.fillStyle = 'rgba(139,151,168,0.9)'
          ctx.fillText(L.noActivity, 8, h - 10)
        }
        if (cam.status === 'degraded') {
          ctx.fillStyle = '#F59E0B'
          ctx.textAlign = 'center'
          ctx.fillText(L.degraded, w / 2, fs + 6)
          ctx.textAlign = 'left'
        }
      }
      ctx.textAlign = 'right'
      ctx.fillStyle = 'rgba(139,151,168,0.75)'
      ctx.font = `${fs * 0.85}px IBM Plex Mono, monospace`
      ctx.fillText(L.synthetic, w - 8, h - 10)
      ctx.textAlign = 'left'
    }
    raf = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [cameraId, large])
  return <canvas ref={ref} className="block h-full w-full rounded-[3px] bg-black" role="img" aria-label={`${cameraId} synthetic view`} />
}
