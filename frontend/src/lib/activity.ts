import type { ActivityEntry } from '../types'

type Tx = (key: string, params?: Record<string, string | number>) => string

/** Activity params may carry enum values (scenario ids, categories, results); show them translated. */
export function translateParams(params: ActivityEntry['params'], tx: Tx): Record<string, string | number> | undefined {
  if (!params) return undefined
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (k === 'scenario') out[k] = tx(`scenario.${v}`)
    else if (k === 'category') out[k] = tx(`cat.${v}`) === `cat.${v}` ? tx(`credKind.${v}`) : tx(`cat.${v}`)
    else if (k === 'severity') out[k] = tx(`sev.${v}`)
    else if (k === 'source') out[k] = tx(`src.${v}`)
    else if (k === 'mode') out[k] = tx(`mode.${v}`)
    else if (k === 'alg') out[k] = tx(`alg.${v}`)
    else if (k === 'result') out[k] = tx(`ver.${v}`)
    else if (k === 'reason') out[k] = tx(`reason.${v}`)
    else out[k] = v
  }
  return out
}

export function activityText(a: ActivityEntry, tx: Tx): string {
  return tx(a.key, translateParams(a.params, tx))
}
