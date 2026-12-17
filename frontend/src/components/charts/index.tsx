import type { ReactNode } from 'react'
import { useT } from '../../i18n'
import { CATEGORY_COLOR } from '../../lib/colors'
import type { Category } from '../../types'

export const AXIS = { stroke: '#5B6676', tick: { fill: '#8B97A8', fontSize: 11 }, tickLine: false, axisLine: { stroke: 'rgba(148,163,184,0.2)' } }
export const GRID = { stroke: 'rgba(148,163,184,0.08)', vertical: false }
export const TOOLTIP = {
  contentStyle: { background: '#0b111b', border: '1px solid rgba(148,163,184,0.26)', borderRadius: 4, fontSize: 12, color: '#F5F7FA' },
  labelStyle: { color: '#8B97A8', marginBottom: 4 },
  itemStyle: { padding: 0 },
  cursor: { fill: 'rgba(0,217,255,0.06)', stroke: 'rgba(0,217,255,0.4)' },
}

/** Rows = synthetic ground truth, columns = model prediction. Cell shade = row share (single-hue sequential). */
export function ConfusionMatrix({ labels, matrix, caption }: { labels: Category[]; matrix: number[][]; caption?: ReactNode }) {
  const t = useT()
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-[2px] text-[12px]">
        {caption && <caption className="mb-2 text-start text-[12px] text-muted">{caption}</caption>}
        <thead>
          <tr>
            <th className="p-1 text-start font-normal text-dim">{t('ai.truthPred')}</th>
            {labels.map((l) => (
              <th key={l} scope="col" className="p-1 text-center font-normal text-muted">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-[2px]" style={{ background: CATEGORY_COLOR[l] }} />
                  {t(`catShort.${l}`)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.map((row, i) => {
            const total = row.reduce((a, b) => a + b, 0)
            return (
              <tr key={labels[i]}>
                <th scope="row" className="whitespace-nowrap p-1 text-start font-normal text-muted">
                  {t(`catShort.${labels[i]}`)}
                </th>
                {row.map((v, j) => {
                  const share = total ? v / total : 0
                  const diag = i === j
                  return (
                    <td
                      key={j}
                      className="h-9 min-w-[52px] rounded-[2px] text-center font-mono"
                      style={{
                        background: `rgba(0,217,255,${0.04 + share * 0.62})`,
                        color: share > 0.55 ? '#06121a' : '#F5F7FA',
                        outline: diag ? '1px solid rgba(245,247,250,0.35)' : undefined,
                      }}
                      title={`${t(`cat.${labels[i]}`)} → ${t(`cat.${labels[j]}`)}: ${v} (${(share * 100).toFixed(1)}%)`}
                    >
                      {v}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function ProbabilityBars({ probs }: { probs: Record<Category, number> }) {
  const t = useT()
  const entries = (Object.entries(probs) as [Category, number][]).sort((a, b) => b[1] - a[1])
  return (
    <div className="flex flex-col gap-1.5">
      {entries.map(([c, p]) => (
        <div key={c} className="grid grid-cols-[150px_1fr_52px] items-center gap-2 text-[12.5px]">
          <span className="truncate text-muted">{t(`cat.${c}`)}</span>
          <span className="relative h-2.5 overflow-hidden rounded-[2px] bg-panel-3">
            <span className="absolute inset-y-0 start-0 rounded-[2px]" style={{ width: `${p * 100}%`, background: CATEGORY_COLOR[c] }} />
          </span>
          <span className="text-end font-mono">{(p * 100).toFixed(1)}%</span>
        </div>
      ))}
    </div>
  )
}
