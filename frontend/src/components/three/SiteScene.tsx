// 3D view of the fictional SENTINEL SITE. Map coordinates (x east, y north)
// map to three.js as (x, height, -y). Static geometry comes from sim/world.ts;
// live state (device status, radar tracks, event pings, fusion groups) is read
// from the shared store, mostly inside useFrame to avoid React re-renders.

import { Edges, Line, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { CATEGORY_COLOR, DEVICE_COLOR } from '../../lib/colors'
import { simNow } from '../../store/clock'
import { useSim } from '../../store/useSim'
import { BUILDINGS, CAMERA_SPECS, CHECKPOINT_SPECS, GATES, GROUND_SENSOR_SPECS, PERIMETER, RADAR_SITE, ROADS } from '../../sim/world'
import type { DeviceStatus } from '../../types'

export type Selection = { kind: 'camera' | 'sensor' | 'radar' | 'checkpoint' | 'building' | 'cluster'; id: string } | null

export interface SceneLayers {
  labels: boolean
  coverage: boolean
  events: boolean
  fusion: boolean
}

export interface SceneHandle {
  reset: () => void
  zoom: (factor: number) => void
}

const V = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y)

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function Terrain() {
  const geom = useMemo(() => {
    const g = new THREE.PlaneGeometry(3800, 3800, 150, 150)
    g.rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    const colors: number[] = []
    const low = new THREE.Color('#0a121e')
    const high = new THREE.Color('#1c2a3e')
    const c = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const d = Math.hypot(Math.max(0, Math.abs(x) - 540), Math.max(0, Math.abs(z) - 420))
      const blend = smoothstep(0, 300, d)
      const n = Math.sin(x * 0.0042) * Math.cos(z * 0.0036) * 24 + Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.009 + 0.7) * 9 + Math.cos((x + z) * 0.0021) * 16
      const h = blend * Math.max(-3, n + 12)
      pos.setY(i, h - 0.6)
      c.copy(low).lerp(high, Math.min(1, Math.max(0, h / 45)))
      colors.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    return g
  }, [])
  return (
    <group>
      <mesh geometry={geom} receiveShadow>
        <meshStandardMaterial vertexColors flatShading roughness={0.95} metalness={0} />
      </mesh>
      <mesh geometry={geom} position={[0, 0.3, 0]}>
        <meshBasicMaterial color="#00D9FF" wireframe transparent opacity={0.035} />
      </mesh>
    </group>
  )
}

function shapeGeometry(points: { x: number; y: number }[]) {
  const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(p.x, p.y)))
  const g = new THREE.ShapeGeometry(shape)
  g.rotateX(-Math.PI / 2)
  return g
}

function BasePad() {
  const pad = useMemo(() => shapeGeometry(PERIMETER), [])
  const fence = useMemo(() => [...PERIMETER, PERIMETER[0]].map((p) => V(p.x, p.y, 2.6)), [])
  const posts = useMemo(() => {
    const out: THREE.Vector3[] = []
    for (let i = 0; i < PERIMETER.length; i++) {
      const a = PERIMETER[i]
      const b = PERIMETER[(i + 1) % PERIMETER.length]
      const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 36))
      for (let k = 0; k < n; k++) out.push(V(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, 1.4))
    }
    return out
  }, [])
  const postsRef = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const m = new THREE.Matrix4()
    posts.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z)
      postsRef.current?.setMatrixAt(i, m)
    })
    if (postsRef.current) postsRef.current.instanceMatrix.needsUpdate = true
  }, [posts])
  return (
    <group>
      <mesh geometry={pad} position={[0, 0.05, 0]} receiveShadow>
        <meshStandardMaterial color="#121c2a" roughness={1} />
      </mesh>
      <Line points={fence} color="#FF6A00" lineWidth={1.6} transparent opacity={0.85} />
      <Line points={fence.map((p) => p.clone().setY(1.1))} color="#FF6A00" lineWidth={1} transparent opacity={0.35} />
      <instancedMesh ref={postsRef} args={[undefined, undefined, posts.length]}>
        <boxGeometry args={[0.8, 2.8, 0.8]} />
        <meshStandardMaterial color="#5b6676" />
      </instancedMesh>
    </group>
  )
}

function Roads() {
  const segs = useMemo(() => {
    const out: { x: number; y: number; len: number; ang: number; w: number }[] = []
    for (const r of ROADS) {
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i]
        const b = r.points[i + 1]
        const dx = b.x - a.x
        const dy = b.y - a.y
        out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, len: Math.hypot(dx, dy) + r.width, ang: Math.atan2(dy, dx), w: r.width })
      }
    }
    return out
  }, [])
  return (
    <group>
      {segs.map((s, i) => (
        <mesh key={i} position={[s.x, 0.15, -s.y]} rotation={[0, s.ang, 0]} receiveShadow>
          <boxGeometry args={[s.len, 0.2, s.w]} />
          <meshStandardMaterial color="#1e2838" roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

const BUILDING_COLOR: Record<string, string> = {
  command: '#24364f',
  tower: '#2a3a52',
  radar: '#22324a',
  hangar: '#1f2c40',
  block: '#223047',
  utility: '#1b2738',
}

function Buildings({ labels, onSelect }: { labels: boolean; onSelect: (s: Selection) => void }) {
  return (
    <group>
      {BUILDINGS.map((b) => {
        const click = (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation()
          onSelect({ kind: 'building', id: b.id })
        }
        if (b.kind === 'tower') {
          return (
            <group key={b.id} position={[b.x, 0, -b.y]} onClick={click}>
              <mesh position={[0, b.h / 2, 0]} castShadow>
                <cylinderGeometry args={[4, 6, b.h, 10]} />
                <meshStandardMaterial color={BUILDING_COLOR.tower} />
                <Edges color="#00D9FF" threshold={30} transparent opacity={0.3} />
              </mesh>
              <mesh position={[0, b.h + 3, 0]} castShadow>
                <cylinderGeometry args={[9, 7, 6, 8]} />
                <meshStandardMaterial color="#31445f" emissive="#00D9FF" emissiveIntensity={0.15} />
                <Edges color="#00D9FF" transparent opacity={0.6} />
              </mesh>
              <mesh position={[0, b.h + 10, 0]}>
                <cylinderGeometry args={[0.4, 0.4, 8, 6]} />
                <meshStandardMaterial color="#8B97A8" />
              </mesh>
              {labels && <Label text={b.name} y={b.h + 18} />}
            </group>
          )
        }
        if (b.kind === 'radar') return null
        return (
          <group key={b.id} position={[b.x, 0, -b.y]} onClick={click}>
            <mesh position={[0, b.h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[b.w, b.h, b.d]} />
              <meshStandardMaterial color={BUILDING_COLOR[b.kind]} roughness={0.85} />
              <Edges color={b.kind === 'command' ? '#FF6A00' : '#00D9FF'} transparent opacity={b.kind === 'command' ? 0.8 : 0.22} />
            </mesh>
            {b.kind === 'command' && (
              <mesh position={[0, b.h + 0.6, 0]}>
                <boxGeometry args={[b.w * 0.5, 1.2, b.d * 0.5]} />
                <meshStandardMaterial color="#2d4262" emissive="#FF6A00" emissiveIntensity={0.25} />
              </mesh>
            )}
            {labels && <Label text={b.name} y={b.h + 8} strong={b.kind === 'command'} />}
          </group>
        )
      })}
      {GATES.map((g) => (
        <group key={g.id} position={[g.x, 0, -g.y]} rotation={[0, (-g.rotation * Math.PI) / 180, 0]}>
          <mesh position={[-9, 3, 0]}>
            <boxGeometry args={[2, 6, 2]} />
            <meshStandardMaterial color="#FF6A00" emissive="#FF6A00" emissiveIntensity={0.3} />
          </mesh>
          <mesh position={[9, 3, 0]}>
            <boxGeometry args={[2, 6, 2]} />
            <meshStandardMaterial color="#FF6A00" emissive="#FF6A00" emissiveIntensity={0.3} />
          </mesh>
          <mesh position={[0, 5.5, 0]}>
            <boxGeometry args={[20, 0.8, 0.8]} />
            <meshStandardMaterial color="#F5F7FA" />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// Labels are drawn into canvas textures and shown as screen-space sprites.
// (DOM overlays per label cost a layout per frame and break on unmount.)
const LABEL_FONT = '"IBM Plex Sans Condensed", "IBM Plex Sans Arabic", sans-serif'

function makeLabelTexture(text: string, strong: boolean, color: string, border: string) {
  const ratio = 2
  const fontPx = strong ? 12.5 : 11
  const font = `${strong ? 600 : 500} ${fontPx * ratio}px ${LABEL_FONT}`
  const c = document.createElement('canvas')
  const g = c.getContext('2d')!
  g.font = font
  const padX = 6 * ratio
  const h = Math.ceil((fontPx + 6) * ratio)
  const w = Math.ceil(g.measureText(text).width + padX * 2)
  c.width = w
  c.height = h
  g.font = font
  g.fillStyle = 'rgba(8,11,18,0.78)'
  g.strokeStyle = border
  g.lineWidth = ratio
  g.beginPath()
  g.roundRect(ratio / 2, ratio / 2, w - ratio, h - ratio, 3 * ratio)
  g.fill()
  g.stroke()
  g.fillStyle = color
  g.textBaseline = 'middle'
  g.fillText(text, padX, h / 2 + ratio / 2)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  return { tex, w: w / ratio, h: h / ratio }
}

function Label({ text, y, strong, color, border }: { text: string; y: number; strong?: boolean; color?: string; border?: string }) {
  const viewportH = useThree((st) => st.size.height)
  const fov = useThree((st) => (st.camera as THREE.PerspectiveCamera).fov ?? 42)
  const label = useMemo(
    () => makeLabelTexture(text, Boolean(strong), color ?? (strong ? '#F5F7FA' : '#c3ccd8'), border ?? 'rgba(148,163,184,0.3)'),
    [text, strong, color, border],
  )
  useEffect(() => () => label.tex.dispose(), [label])
  // sizeAttenuation=false: scale is in view units; convert CSS pixels to them
  const k = (2 * Math.tan(((fov / 2) * Math.PI) / 180)) / Math.max(1, viewportH)
  return (
    <sprite position={[0, y, 0]} scale={[label.w * k, label.h * k, 1]} renderOrder={20}>
      <spriteMaterial map={label.tex} transparent depthTest={false} depthWrite={false} sizeAttenuation={false} />
    </sprite>
  )
}

function sweepBearing() {
  const s = useSim.getState()
  const t = simNow() - s.sessionStartedAt
  return ((t / (s.radar.periodS * 1000)) * 360) % 360
}

function RadarStation({ coverage, labels, onSelect }: { coverage: boolean; labels: boolean; onSelect: (s: Selection) => void }) {
  const dish = useRef<THREE.Group>(null)
  const beam = useRef<THREE.Mesh>(null)
  const status = useSim((s) => s.radar.status)
  const beamGeom = useMemo(() => {
    const pts = [new THREE.Vector2(0, 0)]
    for (let a = -1.5; a <= 1.5; a += 0.5) pts.push(new THREE.Vector2(Math.sin((a * Math.PI) / 180) * RADAR_SITE.range, Math.cos((a * Math.PI) / 180) * RADAR_SITE.range))
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts))
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  const ring = useMemo(() => Array.from({ length: 121 }, (_, i) => V(Math.sin((i / 120) * Math.PI * 2) * RADAR_SITE.range, Math.cos((i / 120) * Math.PI * 2) * RADAR_SITE.range, 0.6)), [])
  useFrame(() => {
    const b = (sweepBearing() * Math.PI) / 180
    const active = status === 'online' || status === 'degraded'
    if (dish.current && active) dish.current.rotation.y = -b
    if (beam.current) {
      beam.current.rotation.y = -b
      beam.current.visible = active && coverage
    }
  })
  return (
    <group>
      <group position={[RADAR_SITE.x, 0, -RADAR_SITE.y]} onClick={(e) => (e.stopPropagation(), onSelect({ kind: 'radar', id: RADAR_SITE.id }))}>
        <mesh position={[0, 4, 0]} castShadow>
          <boxGeometry args={[26, 8, 26]} />
          <meshStandardMaterial color={BUILDING_COLOR.radar} />
          <Edges color="#00D9FF" transparent opacity={0.4} />
        </mesh>
        <mesh position={[0, 12, 0]}>
          <cylinderGeometry args={[1.5, 2.5, 8, 8]} />
          <meshStandardMaterial color="#5b6676" />
        </mesh>
        <group ref={dish} position={[0, 17, 0]}>
          <mesh rotation={[Math.PI / 2.4, 0, 0]} position={[0, 0, -1]}>
            <boxGeometry args={[18, 6, 0.8]} />
            <meshStandardMaterial color="#c3ccd8" emissive="#00D9FF" emissiveIntensity={0.2} metalness={0.4} roughness={0.4} />
          </mesh>
        </group>
        <mesh position={[0, 24, 0]}>
          <sphereGeometry args={[1.2, 10, 10]} />
          <meshBasicMaterial color={DEVICE_COLOR[status]} />
        </mesh>
        {labels && <Label text={`${RADAR_SITE.id} · Radar`} y={34} color="#00D9FF" />}
      </group>
      <mesh ref={beam} geometry={beamGeom} position={[RADAR_SITE.x, 0.8, -RADAR_SITE.y]}>
        <meshBasicMaterial color="#00D9FF" transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {coverage && <Line points={ring.map((p) => p.clone().add(V(RADAR_SITE.x, RADAR_SITE.y)))} color="#00D9FF" lineWidth={1} transparent opacity={0.28} dashed dashSize={20} gapSize={14} />}
    </group>
  )
}

function CameraMarker({ spec, coverage, labels, onSelect }: { spec: (typeof CAMERA_SPECS)[number]; coverage: boolean; labels: boolean; onSelect: (s: Selection) => void }) {
  const status = useSim((s) => s.cameras.find((c) => c.id === spec.id)?.status ?? 'online') as DeviceStatus
  const active = useSim((s) => Boolean(s.cameras.find((c) => c.id === spec.id)?.activity))
  const wedge = useMemo(() => {
    const pts = [{ x: 0, y: 0 }]
    for (let a = -spec.fov / 2; a <= spec.fov / 2 + 0.01; a += spec.fov / 12) {
      const b = ((spec.heading + a) * Math.PI) / 180
      pts.push({ x: Math.sin(b) * spec.range, y: Math.cos(b) * spec.range })
    }
    return shapeGeometry(pts)
  }, [spec])
  const color = status === 'online' ? (active ? '#FF6A00' : '#00D9FF') : DEVICE_COLOR[status]
  return (
    <group position={[spec.x, 0, -spec.y]}>
      {coverage && status !== 'offline' && (
        <mesh geometry={wedge} position={[0, 0.5, 0]}>
          <meshBasicMaterial color={color} transparent opacity={active ? 0.16 : 0.07} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
      <group onClick={(e) => (e.stopPropagation(), onSelect({ kind: 'camera', id: spec.id }))}>
        <mesh position={[0, 4, 0]}>
          <cylinderGeometry args={[0.5, 0.5, 8, 6]} />
          <meshStandardMaterial color="#5b6676" />
        </mesh>
        <mesh position={[0, 8.5, 0]} rotation={[0, (-spec.heading * Math.PI) / 180, 0]}>
          <boxGeometry args={[3, 2.4, 5]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.55} />
        </mesh>
        <mesh position={[0, 6, 0]} visible={false}>
          <sphereGeometry args={[12, 6, 6]} />
        </mesh>
      </group>
      {labels && <Label text={spec.id} y={16} color={color} />}
    </group>
  )
}

function SensorMarker({ spec, labels, onSelect }: { spec: (typeof GROUND_SENSOR_SPECS)[number]; labels: boolean; onSelect: (s: Selection) => void }) {
  const status = useSim((s) => s.sensors.find((g) => g.id === spec.id)?.status ?? 'online') as DeviceStatus
  const pulse = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const s = useSim.getState()
    const g = s.sensors.find((x) => x.id === spec.id)
    const m = pulse.current
    if (!m || !g) return
    const age = g.lastEventAt ? (simNow() - g.lastEventAt) / 1000 : 99
    if (age < 8) {
      const k = (age % 2) / 2
      m.visible = true
      m.scale.setScalar(1 + k * 5)
      ;(m.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - k)
    } else m.visible = false
  })
  const color = DEVICE_COLOR[status]
  return (
    <group position={[spec.x, 0, -spec.y]} onClick={(e) => (e.stopPropagation(), onSelect({ kind: 'sensor', id: spec.id }))}>
      <mesh position={[0, 1.5, 0]}>
        {spec.type === 'environmental' ? <coneGeometry args={[3, 12, 4]} /> : <cylinderGeometry args={[3.2, 3.2, 3, 12]} />}
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} />
      </mesh>
      <mesh ref={pulse} position={[0, 0.7, 0]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[5, 6.5, 32]} />
        <meshBasicMaterial color="#9887ef" transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh visible={false}>
        <sphereGeometry args={[12, 6, 6]} />
      </mesh>
      {labels && <Label text={spec.id} y={spec.type === 'environmental' ? 18 : 11} color="#c4bcf5" />}
    </group>
  )
}

function Checkpoints({ labels, onSelect }: { labels: boolean; onSelect: (s: Selection) => void }) {
  return (
    <group>
      {CHECKPOINT_SPECS.map((c) => (
        <group key={c.id} position={[c.x, 0, -c.y]} onClick={(e) => (e.stopPropagation(), onSelect({ kind: 'checkpoint', id: c.id }))}>
          <mesh position={[6, 2.2, 6]}>
            <boxGeometry args={[2.2, 4.4, 1.2]} />
            <meshStandardMaterial color="#e24d8b" emissive="#e24d8b" emissiveIntensity={0.45} />
          </mesh>
          <mesh visible={false} position={[6, 3, 6]}>
            <sphereGeometry args={[9, 6, 6]} />
          </mesh>
          {labels && <Label text={c.id} y={10} color="#f19bbf" />}
        </group>
      ))}
    </group>
  )
}

const MAX_TRACKS = 80
function RadarTracks() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const col = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const s = useSim.getState()
    const now = simNow()
    const dtS = (now - s.simTime) / 1000
    const contacts = s.radar.enabled ? s.radar.contacts : []
    let i = 0
    for (const c of contacts) {
      if (i >= MAX_TRACKS) break
      const x = c.x + c.vx * dtS
      const y = c.y + c.vy * dtS
      const sc = c.kind === 'radar_env_interference' ? 2.2 : 3.4
      m.makeScale(sc, sc, sc).setPosition(x, 6, -y)
      mesh.setMatrixAt(i, m)
      col.set(c.kind === 'radar_env_interference' ? '#00a888' : c.kind === 'radar_fault' ? '#d28e05' : c.kind === 'radar_unknown_moving' ? '#FF6A00' : '#00D9FF')
      mesh.setColorAt(i, col)
      i++
    }
    mesh.count = i
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX_TRACKS]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

const MAX_PINGS = 48
function EventPings() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const m = useMemo(() => new THREE.Matrix4(), [])
  const q = useMemo(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), [])
  const col = useMemo(() => new THREE.Color(), [])
  const bg = useMemo(() => new THREE.Color('#0a121e'), [])
  useFrame(() => {
    const mesh = ref.current
    if (!mesh) return
    const s = useSim.getState()
    const now = simNow()
    let i = 0
    for (const ev of s.events) {
      const age = (now - ev.ts) / 1000
      if (age > 24) break
      if (i >= MAX_PINGS) break
      const k = Math.max(0, age) / 24
      const scale = 6 + ((age * 14) % 34)
      m.compose(new THREE.Vector3(ev.x, 1 + i * 0.01, -ev.y), q, new THREE.Vector3(scale, scale, scale))
      mesh.setMatrixAt(i, m)
      col.set(ev.analysis ? CATEGORY_COLOR[ev.analysis.category] : '#8B97A8').lerp(bg, k * 0.85)
      mesh.setColorAt(i, col)
      i++
    }
    mesh.count = i
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX_PINGS]} frustumCulled={false}>
      <ringGeometry args={[0.82, 1, 40]} />
      <meshBasicMaterial transparent opacity={0.9} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </instancedMesh>
  )
}

function FusionMarkers({ onSelect }: { onSelect: (s: Selection) => void }) {
  const clusters = useSim((s) => s.clusters)
  const open = useMemo(() => clusters.filter((c) => c.status === 'open' && c.fusedCategory !== 'normal' && c.members.length > 1).slice(0, 8), [clusters])
  return (
    <group>
      {open.map((c) => (
        <group key={c.id} position={[c.centroid.x, 0, -c.centroid.y]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1.2, 0]} onClick={(e) => (e.stopPropagation(), onSelect({ kind: 'cluster', id: c.id }))}>
            <ringGeometry args={[40, 44, 48]} />
            <meshBasicMaterial color={CATEGORY_COLOR[c.fusedCategory]} transparent opacity={0.55} depthWrite={false} />
          </mesh>
          <Label text={`${c.id} · ${c.sources.length} src`} y={22} color="#F5F7FA" border={CATEGORY_COLOR[c.fusedCategory]} />
        </group>
      ))}
    </group>
  )
}

function Controls({ handleRef }: { handleRef: React.RefObject<SceneHandle | null> }) {
  const controls = useRef<OrbitControlsImpl>(null)
  useEffect(() => {
    const h = handleRef as React.MutableRefObject<SceneHandle | null>
    h.current = {
      reset: () => controls.current?.reset(),
      zoom: (factor: number) => {
        const c = controls.current
        if (!c) return
        const cam = c.object
        const offset = cam.position.clone().sub(c.target).multiplyScalar(factor)
        const len = Math.min(2600, Math.max(140, offset.length()))
        offset.setLength(len)
        cam.position.copy(c.target).add(offset)
        c.update()
      },
    }
  }, [handleRef])
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={140}
      maxDistance={2600}
      maxPolarAngle={Math.PI / 2.15}
      target={[0, 0, -20]}
    />
  )
}

export default function SiteScene({
  layers,
  onSelect,
  handleRef,
}: {
  layers: SceneLayers
  onSelect: (s: Selection) => void
  handleRef: React.RefObject<SceneHandle | null>
}) {
  return (
    <Canvas
      shadows={false}
      dpr={[1, 1.75]}
      camera={{ position: [430, 560, 760], fov: 42, near: 5, far: 9000 }}
      onPointerMissed={() => onSelect(null)}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      style={{ background: 'transparent' }}
    >
      <color attach="background" args={['#070b12']} />
      <fog attach="fog" args={['#070b12', 1600, 4200]} />
      <hemisphereLight args={['#9fb8d6', '#05080d', 0.55]} />
      <directionalLight position={[-600, 900, 400]} intensity={1.1} color="#dbe7f5" />
      <directionalLight position={[800, 300, -600]} intensity={0.25} color="#FF6A00" />
      <Terrain />
      <BasePad />
      <Roads />
      <Buildings labels={layers.labels} onSelect={onSelect} />
      <RadarStation coverage={layers.coverage} labels={layers.labels} onSelect={onSelect} />
      {CAMERA_SPECS.map((c) => (
        <CameraMarker key={c.id} spec={c} coverage={layers.coverage} labels={layers.labels} onSelect={onSelect} />
      ))}
      {GROUND_SENSOR_SPECS.map((g) => (
        <SensorMarker key={g.id} spec={g} labels={layers.labels} onSelect={onSelect} />
      ))}
      <Checkpoints labels={layers.labels} onSelect={onSelect} />
      {layers.events && <EventPings />}
      {layers.events && <RadarTracks />}
      {layers.fusion && <FusionMarkers onSelect={onSelect} />}
      <Controls handleRef={handleRef} />
    </Canvas>
  )
}
