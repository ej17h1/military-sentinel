// SENTINEL ID -- simulated passive credential (NFC-style badge) management.
//
// Privacy-by-design rules enforced here:
//  * A credential is only ever read at a checkpoint at the moment of a
//    verification. There is no location tracking between checkpoints.
//  * Verification records hold: credential ref, checkpoint, result, time.
//  * Nothing in this module (or in fusion.ts) links a badge holder to a radar
//    or camera detection.
// No radio transmission is performed or emulated: this is a logic simulation.

import type { CredentialStatus, Personnel, Verification, VerificationReason, VerificationResult } from '../types'
import type { Rng } from './rng'

const DAY = 86_400_000

export function effectiveStatus(p: Personnel, now: number): CredentialStatus {
  if (p.status === 'revoked' || p.status === 'suspended') return p.status
  if (p.expiresAt < now) return 'expired'
  return 'active'
}

/** Non-cryptographic 53-bit demo fingerprint (cyrb53). Labelled as such in the UI. */
export function fingerprint(input: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0)
  return n.toString(16).toUpperCase().padStart(14, '0')
}

export function makeCredentialRef(rng: Rng): string {
  const hex = () => rng.int(0, 0xffff).toString(16).toUpperCase().padStart(4, '0')
  return `SID-${hex()}-${hex()}`
}

export interface VerifyOutcome {
  result: VerificationResult
  reason: VerificationReason
  personnel: Personnel | null
}

export function evaluateCredential(
  personnel: Personnel[],
  presentedRef: string,
  checkpointId: string,
  readerHealth: number,
  now: number,
): VerifyOutcome {
  if (readerHealth < 0.3) return { result: 'error', reason: 'reader_fault', personnel: null }
  const p = personnel.find((x) => x.credentialRef === presentedRef) ?? null
  if (!p) return { result: 'denied', reason: 'unknown_credential', personnel: null }
  const st = effectiveStatus(p, now)
  if (st !== 'active') return { result: 'denied', reason: st, personnel: p }
  if (!p.zones.includes(checkpointId)) return { result: 'denied', reason: 'zone_not_authorized', personnel: p }
  return { result: 'granted', reason: 'ok', personnel: p }
}

export interface SeedPerson {
  id: string
  name: string
  service: 'officer' | 'enlisted'
  department: string
  status: CredentialStatus
  validDays: number
  zones: string[]
}

// Fictional records only.
export const SEED_PERSONNEL: SeedPerson[] = [
  { id: 'OFF-1025', name: 'Officer Demo', service: 'officer', department: 'Engineering', status: 'active', validDays: 300, zones: ['CP-GA', 'CP-GB', 'CP-CC', 'CP-LD'] },
  { id: 'ENL-2048', name: 'Enlisted Demo', service: 'enlisted', department: 'Logistics', status: 'active', validDays: 240, zones: ['CP-GA', 'CP-GB', 'CP-LD'] },
  { id: 'OFF-1030', name: 'Officer Demo 2', service: 'officer', department: 'Administration', status: 'active', validDays: -12, zones: ['CP-GA', 'CP-CC'] },
  { id: 'ENL-2099', name: 'Enlisted Demo 2', service: 'enlisted', department: 'Maintenance', status: 'revoked', validDays: 180, zones: ['CP-GA', 'CP-CC', 'CP-LD'] },
  { id: 'OFF-1041', name: 'Officer Demo 3', service: 'officer', department: 'Communications', status: 'active', validDays: 410, zones: ['CP-GA', 'CP-CC', 'CP-RS'] },
  { id: 'OFF-1057', name: 'Officer Demo 4', service: 'officer', department: 'Command Staff', status: 'active', validDays: 520, zones: ['CP-GA', 'CP-GB', 'CP-CC', 'CP-RS', 'CP-LD'] },
  { id: 'ENL-2113', name: 'Enlisted Demo 3', service: 'enlisted', department: 'Radar Operations', status: 'active', validDays: 330, zones: ['CP-GA', 'CP-RS'] },
  { id: 'ENL-2120', name: 'Enlisted Demo 4', service: 'enlisted', department: 'Site Security', status: 'active', validDays: 150, zones: ['CP-GA', 'CP-GB', 'CP-CC'] },
  { id: 'ENL-2134', name: 'Enlisted Demo 5', service: 'enlisted', department: 'Medical', status: 'active', validDays: 95, zones: ['CP-GA', 'CP-CC'] },
  { id: 'ENL-2141', name: 'Enlisted Demo 6', service: 'enlisted', department: 'Logistics', status: 'active', validDays: 60, zones: ['CP-GB', 'CP-LD'] },
  { id: 'OFF-1062', name: 'Officer Demo 5', service: 'officer', department: 'Training', status: 'active', validDays: 200, zones: ['CP-GA', 'CP-CC'] },
  { id: 'ENL-2156', name: 'Enlisted Demo 7', service: 'enlisted', department: 'Maintenance', status: 'suspended', validDays: 120, zones: ['CP-GA', 'CP-LD'] },
]

export const DEPARTMENTS = [
  'Engineering',
  'Logistics',
  'Administration',
  'Maintenance',
  'Communications',
  'Command Staff',
  'Radar Operations',
  'Site Security',
  'Medical',
  'Training',
]

export function seedPersonnel(rng: Rng, now: number): Personnel[] {
  return SEED_PERSONNEL.map((s) => {
    const credentialRef = makeCredentialRef(rng)
    return {
      id: s.id,
      name: s.name,
      service: s.service,
      department: s.department,
      credentialRef,
      fingerprint: fingerprint(`${credentialRef}:${s.id}`),
      status: s.status,
      issuedAt: now - 365 * DAY + s.validDays * DAY,
      expiresAt: now + s.validDays * DAY,
      revokedAt: s.status === 'revoked' ? now - 9 * DAY : undefined,
      revokeReason: s.status === 'revoked' ? 'Reported lost' : undefined,
      zones: s.zones,
      updatedAt: now,
    }
  })
}

export function nextPersonnelId(existing: Personnel[], service: 'officer' | 'enlisted'): string {
  const prefix = service === 'officer' ? 'OFF' : 'ENL'
  const base = service === 'officer' ? 1000 : 2000
  const nums = existing.filter((p) => p.id.startsWith(prefix)).map((p) => Number(p.id.split('-')[1]) || base)
  return `${prefix}-${Math.max(base, ...nums) + 1}`
}

export function verificationToTruth(v: Pick<Verification, 'result'>): 'normal' | 'credential_failure' | 'malfunction' {
  if (v.result === 'granted') return 'normal'
  if (v.result === 'denied') return 'credential_failure'
  return 'malfunction'
}

export const DAY_MS = DAY
