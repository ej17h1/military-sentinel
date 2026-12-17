// Chart & semantic colours. Categorical slots were validated with the dataviz
// palette checker against the #111A27 panel surface (lightness band, chroma,
// CVD separation, normal-vision floor, contrast all PASS).
import type { Category, DeviceStatus, Severity, Source } from '../types'

export const SOURCE_COLOR: Record<Source, string> = {
  radar: '#0AA6C8',
  camera: '#d28e05',
  ground: '#9887ef',
  credential: '#e24d8b',
}

export const CATEGORY_COLOR: Record<Category, string> = {
  normal: '#338ced',
  unknown: '#e76624',
  environmental: '#00a888',
  malfunction: '#d28e05',
  credential_failure: '#e24d8b',
}

// Status colours are reserved for state and always ship with an icon + label.
export const SEVERITY_COLOR: Record<Severity, string> = {
  info: '#8B97A8',
  low: '#38BDF8',
  medium: '#F59E0B',
  high: '#FF6A00',
  critical: '#EF4444',
}

export const DEVICE_COLOR: Record<DeviceStatus, string> = {
  online: '#22C55E',
  degraded: '#F59E0B',
  offline: '#EF4444',
  standby: '#8B97A8',
}

export const BRAND = {
  bg: '#080B12',
  panel: '#111A27',
  panel2: '#172436',
  orange: '#FF6A00',
  cyan: '#00D9FF',
  ink: '#F5F7FA',
  muted: '#8B97A8',
  line: 'rgba(148,163,184,0.14)',
}
