// Top-down SVG map of the fictional site. North is up. Used on the sensor
// network page and as the fallback when WebGL is unavailable.

import { useMemo } from 'react'
import { CATEGORY_COLOR, DEVICE_COLOR } from '../../lib/colors'
import { BUILDINGS, CAMERA_SPECS, CHECKPOINT_SPECS, PERIMETER, RADAR_SITE, ROADS } from '../../sim/world'
import { useSim } from '../../store/useSim'

export interface MapSelection {
  kind: 'camera' | 'sensor' | 'radar' | 'checkpoint' | 'building' | 'cluster'
  id: string
}

const P = (x: number, y: number) => `${x},${-y}`

export function SiteMap2D({
  selected,
  onSelect,
  showCameras = true,
  showEvents = true,
  highlightSensors = true,
  className,
}: {
  selected?: string | null
  onSelect?: (s: MapSelection) => void
  showCameras?: boolean
  showEvents?: boolean
  highlightSensors?: boolean
  className?: string
}) {
  const sensors = useSim((s) => s.sensors)
  const cameras = useSim((s) => s.cameras)
  const events = useSim((s) => s.events)
  const simTime = useSim((s) => s.simTime)
  const radarStatus = useSim((s) => s.radar.status)
  const recent = useMemo(() => events.filter((e) => simTime - e.ts < 30_000).slice(0, 30), [events, simTime])
  const wedges = useMemo(
    () =>
      CAMERA_SPECS.map((c) => {
        const r = c.range
        const a0 = ((c.heading - c.fov / 2) * Math.PI) / 180
        const a1 = ((c.heading + c.fov / 2) * Math.PI) / 180
        return {
          id: c.id,
          d: `M${P(c.x, c.y)} L${P(c.x + Math.sin(a0) * r, c.y + Math.cos(a0) * r)} A${r},${r} 0 0,1 ${P(c.x + Math.sin(a1) * r, c.y + Math.cos(a1) * r)} Z`,
        }
      }),
    [],
  )
  return (
    <svg viewBox="-720 -720 1440 1300" className={className} role="img" aria-label="Site map (fictional)" style={{ width: '100%', height: '100%' }}>
      <defs>
        <pattern id="minor" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(0,217,255,0.05)" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="-720" y="-720" width="1440" height="1300" fill="url(#minor)" />
      <circle cx={RADAR_SITE.x} cy={-RADAR_SITE.y} r={RADAR_SITE.range} fill="none" stroke="rgba(0,217,255,0.12)" strokeDasharray="10 10" />
      <polygon points={PERIMETER.map((p) => P(p.x, p.y)).join(' ')} fill="#111a27" stroke="#FF6A00" strokeWidth="3" />
      {ROADS.map((r) => (
        <polyline key={r.id} points={r.points.map((p) => P(p.x, p.y)).join(' ')} fill="none" stroke="#223047" strokeWidth={r.width} strokeLinejoin="round" />
      ))}
      {BUILDINGS.map((b) => (
        <g key={b.id} onClick={() => onSelect?.({ kind: 'building', id: b.id })} style={{ cursor: onSelect ? 'pointer' : undefined }}>
          <rect x={b.x - b.w / 2} y={-b.y - b.d / 2} width={b.w} height={b.d} fill={b.kind === 'command' ? '#24364f' : '#1c2a3e'} stroke={b.kind === 'command' ? '#FF6A00' : 'rgba(0,217,255,0.3)'} strokeWidth="1.5" />
          <text x={b.x} y={-b.y + 4} textAnchor="middle" fontSize="13" fill="#8B97A8" fontFamily="IBM Plex Sans Condensed">
            {b.id}
          </text>
        </g>
      ))}
      {showCameras &&
        wedges.map((w) => {
          const cam = cameras.find((c) => c.id === w.id)
          const st = cam?.status ?? 'online'
          return <path key={w.id} d={w.d} fill={cam?.activity ? 'rgba(255,106,0,0.14)' : 'rgba(0,217,255,0.06)'} stroke={st === 'offline' ? '#EF4444' : 'rgba(0,217,255,0.25)'} strokeDasharray={st === 'offline' ? '6 6' : undefined} />
        })}
      {showCameras &&
        cameras.map((c) => (
          <g key={c.id} onClick={() => onSelect?.({ kind: 'camera', id: c.id })} style={{ cursor: onSelect ? 'pointer' : undefined }}>
            <rect x={c.x - 8} y={-c.y - 8} width="16" height="16" fill={DEVICE_COLOR[c.status]} stroke={selected === c.id ? '#F5F7FA' : '#080B12'} strokeWidth="3" />
            <text x={c.x + 14} y={-c.y - 10} fontSize="13" fill="#c3ccd8" fontFamily="IBM Plex Mono">
              {c.id}
            </text>
          </g>
        ))}
      <g onClick={() => onSelect?.({ kind: 'radar', id: RADAR_SITE.id })} style={{ cursor: onSelect ? 'pointer' : undefined }}>
        <circle cx={RADAR_SITE.x} cy={-RADAR_SITE.y} r="14" fill="#0b111b" stroke={DEVICE_COLOR[radarStatus]} strokeWidth="4" />
        <text x={RADAR_SITE.x + 20} y={-RADAR_SITE.y + 5} fontSize="13" fill="#00D9FF" fontFamily="IBM Plex Mono">
          {RADAR_SITE.id}
        </text>
      </g>
      {CHECKPOINT_SPECS.map((c) => (
        <g key={c.id} onClick={() => onSelect?.({ kind: 'checkpoint', id: c.id })} style={{ cursor: onSelect ? 'pointer' : undefined }}>
          <rect x={c.x - 7} y={-c.y - 7} width="14" height="14" transform={`rotate(45 ${c.x} ${-c.y})`} fill="#e24d8b" stroke="#080B12" strokeWidth="2" />
        </g>
      ))}
      {showEvents &&
        recent.map((e) => {
          const age = (simTime - e.ts) / 30_000
          return <circle key={e.id} cx={e.x} cy={-e.y} r={10 + age * 30} fill="none" stroke={e.analysis ? CATEGORY_COLOR[e.analysis.category] : '#8B97A8'} strokeOpacity={1 - age} strokeWidth="2.5" />
        })}
      {sensors.map((g) => (
        <g key={g.id} onClick={() => onSelect?.({ kind: 'sensor', id: g.id })} style={{ cursor: onSelect ? 'pointer' : undefined }}>
          {selected === g.id && <circle cx={g.x} cy={-g.y} r="22" fill="none" stroke="#F5F7FA" strokeWidth="2" />}
          {g.type === 'environmental' ? (
            <polygon points={`${g.x},${-g.y - 12} ${g.x + 11},${-g.y + 8} ${g.x - 11},${-g.y + 8}`} fill={DEVICE_COLOR[g.status]} stroke="#080B12" strokeWidth="2" />
          ) : (
            <circle cx={g.x} cy={-g.y} r={highlightSensors ? 11 : 8} fill={DEVICE_COLOR[g.status]} stroke="#080B12" strokeWidth="3" />
          )}
          <text x={g.x} y={-g.y + (g.y > 0 ? -18 : 28)} textAnchor="middle" fontSize="13" fill="#c4bcf5" fontFamily="IBM Plex Mono">
            {g.id}
          </text>
        </g>
      ))}
      <g transform="translate(640,-640)" fill="#8B97A8" fontFamily="IBM Plex Sans Condensed" fontSize="16">
        <path d="M0 -26 L9 6 L0 0 L-9 6 Z" fill="#F5F7FA" />
        <text y="26" textAnchor="middle">
          N
        </text>
      </g>
      <g transform="translate(-690,560)" fontFamily="IBM Plex Mono" fontSize="12" fill="#5B6676">
        <line x1="0" x2="200" y1="0" y2="0" stroke="#5B6676" strokeWidth="2" />
        <text y="-6">0</text>
        <text x="200" y="-6" textAnchor="end">
          200 m
        </text>
      </g>
    </svg>
  )
}
