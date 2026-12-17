// Geometry of the FICTIONAL training installation "SENTINEL SITE".
// Local metric coordinates: x = east, y = north, origin at the command center.
// No real-world base layout or real coordinates are used.

import type { Checkpoint, GroundSensorType, Point, SectorId } from '../types'

export const SITE = {
  name: 'SENTINEL SITE (fictional)',
  gridPrefix: 'SIM',
  halfWidth: 420,
  halfHeight: 300,
}

/** Chamfered rectangular perimeter fence, clockwise from north-west. */
export const PERIMETER: Point[] = [
  { x: -380, y: 300 },
  { x: 380, y: 300 },
  { x: 420, y: 260 },
  { x: 420, y: -260 },
  { x: 380, y: -300 },
  { x: -380, y: -300 },
  { x: -420, y: -260 },
  { x: -420, y: 260 },
]

export interface Building {
  id: string
  name: string
  x: number
  y: number
  w: number
  d: number
  h: number
  kind: 'command' | 'tower' | 'radar' | 'hangar' | 'block' | 'utility'
}

export const BUILDINGS: Building[] = [
  { id: 'CMD', name: 'Command Center', x: 0, y: -20, w: 92, d: 58, h: 16, kind: 'command' },
  { id: 'TWR', name: 'Control Tower', x: -260, y: 170, w: 14, d: 14, h: 40, kind: 'tower' },
  { id: 'RDR', name: 'Radar Station', x: 300, y: 180, w: 26, d: 26, h: 8, kind: 'radar' },
  { id: 'ENG', name: 'Engineering Bay', x: -215, y: -165, w: 84, d: 50, h: 12, kind: 'hangar' },
  { id: 'LOG', name: 'Logistics Depot', x: 225, y: -175, w: 104, d: 60, h: 10, kind: 'hangar' },
  { id: 'ADM', name: 'Administration Block', x: 150, y: 70, w: 72, d: 38, h: 13, kind: 'block' },
  { id: 'MNT', name: 'Maintenance Hangar', x: -150, y: 55, w: 88, d: 50, h: 14, kind: 'hangar' },
  { id: 'COM', name: 'Comms Hub', x: -110, y: -95, w: 34, d: 28, h: 9, kind: 'utility' },
  { id: 'MED', name: 'Medical Unit', x: 105, y: -100, w: 40, d: 28, h: 8, kind: 'block' },
  { id: 'PWR', name: 'Power Plant', x: -330, y: -225, w: 38, d: 30, h: 9, kind: 'utility' },
  { id: 'BKS', name: 'Quarters Block', x: -30, y: 180, w: 70, d: 30, h: 11, kind: 'block' },
  { id: 'TRN', name: 'Training Hall', x: 30, y: -200, w: 64, d: 36, h: 10, kind: 'block' },
]

/** Roads as polylines with a width in metres. */
export const ROADS: { id: string; width: number; points: Point[] }[] = [
  { id: 'north-access', width: 12, points: [{ x: 0, y: 560 }, { x: 0, y: 300 }, { x: 0, y: 12 }] },
  { id: 'east-access', width: 12, points: [{ x: 680, y: -100 }, { x: 420, y: -100 }, { x: 46, y: -100 }] },
  {
    id: 'ring',
    width: 9,
    points: [
      { x: -360, y: 250 },
      { x: 360, y: 250 },
      { x: 360, y: -250 },
      { x: -360, y: -250 },
      { x: -360, y: 250 },
    ],
  },
  { id: 'west-link', width: 8, points: [{ x: -360, y: 40 }, { x: -46, y: 40 }] },
  { id: 'radar-spur', width: 7, points: [{ x: 360, y: 180 }, { x: 314, y: 180 }] },
]

export const GATES = [
  { id: 'GATE-A', name: 'Gate Alpha', x: 0, y: 300, rotation: 0 },
  { id: 'GATE-B', name: 'Gate Bravo', x: 420, y: -100, rotation: 90 },
]

export const RADAR_SITE = { id: 'RDR-01', name: 'Surveillance Radar', x: 300, y: 180, range: 1200, periodS: 4 }

export interface CameraSpec {
  id: string
  name: string
  x: number
  y: number
  heading: number
  fov: number
  range: number
}

export const CAMERA_SPECS: CameraSpec[] = [
  { id: 'CAM-01', name: 'Gate Alpha approach', x: 20, y: 292, heading: 20, fov: 72, range: 240 },
  { id: 'CAM-02', name: 'Gate Bravo approach', x: 412, y: -84, heading: 90, fov: 70, range: 240 },
  { id: 'CAM-03', name: 'North fence', x: -250, y: 296, heading: 0, fov: 80, range: 220 },
  { id: 'CAM-04', name: 'West fence', x: -416, y: 0, heading: 270, fov: 80, range: 220 },
  { id: 'CAM-05', name: 'South fence', x: 150, y: -296, heading: 180, fov: 80, range: 220 },
  { id: 'CAM-06', name: 'Radar compound', x: 286, y: 204, heading: 45, fov: 76, range: 260 },
]

export interface GroundSensorSpec {
  id: string
  name: string
  type: GroundSensorType
  x: number
  y: number
}

export const GROUND_SENSOR_SPECS: GroundSensorSpec[] = [
  { id: 'GS-N1', name: 'North line 1', type: 'vibration', x: -150, y: 314 },
  { id: 'GS-N2', name: 'North line 2', type: 'motion', x: 120, y: 314 },
  { id: 'GS-E1', name: 'East line 1', type: 'motion', x: 434, y: 150 },
  { id: 'GS-E2', name: 'East line 2', type: 'vibration', x: 434, y: -200 },
  { id: 'GS-S1', name: 'South line 1', type: 'vibration', x: -120, y: -314 },
  { id: 'GS-S2', name: 'South line 2', type: 'motion', x: 250, y: -314 },
  { id: 'GS-W1', name: 'West line 1', type: 'motion', x: -434, y: 160 },
  { id: 'GS-W2', name: 'West line 2', type: 'vibration', x: -434, y: -150 },
  { id: 'ENV-01', name: 'Weather mast north-west', type: 'environmental', x: -270, y: 190 },
  { id: 'ENV-02', name: 'Weather mast south-east', type: 'environmental', x: 250, y: -230 },
]

export const CHECKPOINT_SPECS: Omit<Checkpoint, 'readerHealth'>[] = [
  { id: 'CP-GA', name: 'Gate Alpha', x: 0, y: 300 },
  { id: 'CP-GB', name: 'Gate Bravo', x: 420, y: -100 },
  { id: 'CP-CC', name: 'Command Center entry', x: 0, y: 12 },
  { id: 'CP-RS', name: 'Radar Station entry', x: 300, y: 160 },
  { id: 'CP-LD', name: 'Logistics Depot entry', x: 225, y: -142 },
]

export const SECTORS: SectorId[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'INT']

/** Compass bearing (deg, clockwise from north) from a to b. */
export function bearing(a: Point, b: Point): number {
  const deg = (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI
  return (deg + 360) % 360
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Distance from the site centre to the fence along a compass bearing. */
export function fenceDistance(bearingDeg: number): number {
  const r = (bearingDeg * Math.PI) / 180
  const dx = Math.abs(Math.sin(r))
  const dy = Math.abs(Math.cos(r))
  return Math.min(dx > 1e-6 ? SITE.halfWidth / dx : Infinity, dy > 1e-6 ? SITE.halfHeight / dy : Infinity)
}

export function isInside(p: Point): boolean {
  return Math.abs(p.x) <= SITE.halfWidth && Math.abs(p.y) <= SITE.halfHeight
}

export function sectorOf(p: Point): SectorId {
  const b = bearing({ x: 0, y: 0 }, p)
  const inner = fenceDistance(b) - 70
  if (Math.hypot(p.x, p.y) < inner) return 'INT'
  const names: SectorId[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  return names[Math.round(b / 45) % 8]
}

export const SECTOR_BEARING: Record<Exclude<SectorId, 'INT'>, number> = {
  N: 0,
  NE: 45,
  E: 90,
  SE: 135,
  S: 180,
  SW: 225,
  W: 270,
  NW: 315,
}

/** Fictional grid reference string, clearly marked as simulated. */
export function gridRef(p: Point): string {
  const e = Math.round(5000 + p.x)
  const n = Math.round(5000 + p.y)
  return `${SITE.gridPrefix} E${String(e).padStart(4, '0')} N${String(n).padStart(4, '0')}`
}
