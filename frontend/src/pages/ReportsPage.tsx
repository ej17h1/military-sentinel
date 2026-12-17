import { Download, FileJson, FileSpreadsheet, Server } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, GRID, TOOLTIP } from '../components/charts'
import { Button, CategoryTag, DeviceStatusTag, Empty, KindBadge, Meter, Panel, SeverityBadge, Stat } from '../components/ui'
import { useT } from '../i18n'
import { CATEGORY_COLOR, SEVERITY_COLOR, SOURCE_COLOR } from '../lib/colors'
import { fmtDuration, fmtNum, fmtPct } from '../lib/format'
import { api } from '../services/api'
import { buildReport, download, stamp, tableRows, toCSV, type ExportTable } from '../services/export'
import { useSim } from '../store/useSim'
import { CATEGORIES, SEVERITIES, SOURCES, type DeviceStatus, type ResolutionCode } from '../types'

const TABLES: ExportTable[] = ['events', 'incidents', 'verifications', 'personnel', 'activity']
const SERVER_TABLES = ['events', 'incidents', 'verifications', 'personnel', 'audit_log']
const RESOLUTIONS: ResolutionCode[] = ['false_alarm', 'environmental', 'maintenance', 'authorized_activity', 'credential_handled', 'other']

export function ReportsPage() {
  const t = useT()
  const stats = useSim((s) => s.stats)
  const personnel = useSim((s) => s.personnel)
  const incidents = useSim((s) => s.incidents)
  const cameras = useSim((s) => s.cameras)
  const sensors = useSim((s) => s.sensors)
  const radar = useSim((s) => s.radar)
  const backendOnline = useSim((s) => s.backend.status === 'online')
  const [msg, setMsg] = useState<string | null>(null)

  const analyzed = Object.values(stats.byPredicted).reduce((a, b) => a + b, 0)
  const agree = stats.confusion.reduce((a, row, i) => a + row[i], 0)
  const ver = stats.verifications
  const verTotal = ver.granted + ver.denied + ver.error
  const inc = stats.incidents

  const catData = CATEGORIES.map((c) => ({ key: c, name: t(`cat.${c}`), truth: stats.byTruth[c], predicted: stats.byPredicted[c] }))
  const srcData = SOURCES.map((s) => ({ key: s, name: t(`src.${s}`), n: stats.bySource[s] }))
  const sevData = SEVERITIES.map((s) => ({ key: s, name: t(`sev.${s}`), n: inc.bySeverity[s] }))
  const perClass = CATEGORIES.map((c, i) => {
    const tp = stats.confusion[i][i]
    const predicted = stats.confusion.reduce((a, row) => a + row[i], 0)
    const actual = stats.confusion[i].reduce((a, b) => a + b, 0)
    return { c, precision: predicted ? tp / predicted : null, recall: actual ? tp / actual : null, support: actual }
  })
  const devices = useMemo(() => {
    const rows: { id: string; type: string; status: DeviceStatus; health: number; battery?: number }[] = [
      { id: radar.id, type: t('src.radar'), status: radar.enabled ? radar.status : 'standby', health: radar.health },
      ...cameras.map((c) => ({ id: c.id, type: t('src.camera'), status: c.status, health: c.health })),
      ...sensors.map((g) => ({ id: g.id, type: t(`gs.${g.type}`), status: g.status, health: g.health, battery: g.battery })),
    ]
    return rows.map((r) => {
      const a = stats.availability[r.id]
      return { ...r, uptime: a && a.total > 0 ? a.up / a.total : null, observed: a?.total ?? 0 }
    })
  }, [radar, cameras, sensors, stats.availability, t])
  const meanUptime = devices.filter((d) => d.uptime !== null).reduce((a, d, _, arr) => a + (d.uptime as number) / arr.length, 0)
  const resolutions = useMemo(() => {
    const m = Object.fromEntries(RESOLUTIONS.map((r) => [r, 0])) as Record<ResolutionCode, number>
    for (const i of incidents) if (i.resolution) m[i.resolution]++
    return m
  }, [incidents])
  const credStatus = useMemo(() => {
    const m: Record<string, number> = { active: 0, expired: 0, revoked: 0, suspended: 0 }
    const now = useSim.getState().simTime
    for (const p of personnel) m[p.status === 'active' && p.expiresAt < now ? 'expired' : p.status]++
    return m
  }, [personnel])

  const exportJSON = () => {
    const s = useSim.getState()
    download(`sentinel-report-${stamp()}.json`, JSON.stringify(buildReport(s), null, 2), 'application/json')
    setMsg(t('rep.exported', { file: 'JSON' }))
  }
  const exportCSV = (table: ExportTable) => {
    const rows = tableRows(useSim.getState(), table)
    if (!rows.length) {
      setMsg(t('rep.emptyTable', { table: t(`rep.table.${table}`) }))
      return
    }
    download(`sentinel-${table}-${stamp()}.csv`, toCSV(rows), 'text/csv')
    setMsg(t('rep.exported', { file: `${t(`rep.table.${table}`)} CSV` }))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={t('rep.totalEvents')} value={fmtNum(stats.eventsTotal)} detail={t('rep.sinceReset')} accent="#00D9FF" />
        <Stat label={t('ai.liveAgreement')} value={fmtPct(analyzed ? agree / analyzed : null)} detail={t('rep.ofAnalyzed', { n: fmtNum(analyzed) })} accent="#22C55E" />
        <Stat label={t('rep.availability')} value={fmtPct(devices.some((d) => d.uptime !== null) ? meanUptime : null)} detail={t('rep.availabilityHint')} accent="#0AA6C8" />
        <Stat label={t('id.verifications')} value={fmtNum(verTotal)} detail={t('rep.grantedPct', { pct: fmtPct(verTotal ? ver.granted / verTotal : null) })} accent="#e24d8b" />
        <Stat label={t('rep.incidentsCreated')} value={inc.created} detail={t('rep.closedN', { n: inc.closed })} accent="#FF6A00" />
        <Stat label={t('inc.mtta')} value={inc.ackCount ? fmtDuration(inc.ackTimeSum / inc.ackCount) : '—'} detail={t('inc.mttr') + ' ' + (inc.resolveCount ? fmtDuration(inc.resolveTimeSum / inc.resolveCount) : '—')} accent="#9887ef" />
      </div>

      <Panel title={t('rep.export')} actions={<KindBadge kind="synthetic" />}>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" icon={<FileJson size={15} />} onClick={exportJSON}>
            {t('rep.exportJson')}
          </Button>
          {TABLES.map((tb) => (
            <Button key={tb} icon={<FileSpreadsheet size={15} />} onClick={() => exportCSV(tb)}>
              {t(`rep.table.${tb}`)} CSV
            </Button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[12.5px]">
          <Server size={14} className="text-muted" />
          {backendOnline ? (
            <>
              <span className="text-muted">{t('rep.serverExports')}</span>
              {SERVER_TABLES.map((tb) => (
                <span key={tb} className="inline-flex gap-1">
                  <a className="inline-flex items-center gap-1 rounded-[3px] border border-line-strong px-2 py-0.5 text-cyan hover:border-cyan/60" href={api.exportUrl(tb, 'csv')} download>
                    <Download size={12} /> {tb}.csv
                  </a>
                  <a className="inline-flex items-center gap-1 rounded-[3px] border border-line-strong px-2 py-0.5 text-cyan hover:border-cyan/60" href={api.exportUrl(tb, 'json')} download>
                    .json
                  </a>
                </span>
              ))}
            </>
          ) : (
            <span className="text-muted">{t('rep.serverOffline')}</span>
          )}
        </div>
        <p role="status" aria-live="polite" className="mt-2 min-h-[18px] text-[12.5px] text-[#6ee79a]">
          {msg}
        </p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={t('rep.byCategory')} actions={<KindBadge kind="synthetic" />}>
          {!stats.eventsTotal ? (
            <Empty title={t('rep.noData')} hint={t('rep.noDataHint')} />
          ) : (
            <>
              <div className="h-[230px]" role="img" aria-label={t('rep.byCategory')}>
                <ResponsiveContainer>
                  <BarChart data={catData} layout="vertical" margin={{ top: 4, right: 40, bottom: 0, left: 8 }} barCategoryGap={6}>
                    <CartesianGrid {...GRID} vertical horizontal={false} />
                    <XAxis type="number" {...AXIS} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" {...AXIS} width={150} reversed={false} />
                    <Tooltip {...TOOLTIP} formatter={(v) => [v, t('rep.truthCount')]} />
                    <Bar dataKey="truth" radius={[0, 4, 4, 0]} maxBarSize={22}>
                      {catData.map((d) => (
                        <Cell key={d.key} fill={CATEGORY_COLOR[d.key]} />
                      ))}
                      <LabelList dataKey="truth" position="right" fill="#F5F7FA" fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <table className="tbl mt-2">
                <thead>
                  <tr>
                    <th>{t('sim.category')}</th>
                    <th>{t('rep.truthCount')}</th>
                    <th>{t('rep.predictedCount')}</th>
                    <th>{t('ai.precision')}</th>
                    <th>{t('ai.recall')}</th>
                  </tr>
                </thead>
                <tbody>
                  {perClass.map((r) => (
                    <tr key={r.c}>
                      <td>
                        <CategoryTag category={r.c} />
                      </td>
                      <td className="font-mono">{stats.byTruth[r.c]}</td>
                      <td className="font-mono">{stats.byPredicted[r.c]}</td>
                      <td className="font-mono">{fmtPct(r.precision)}</td>
                      <td className="font-mono">{fmtPct(r.recall)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11.5px] text-dim">{t('rep.categoryNote')}</p>
            </>
          )}
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel title={t('rep.bySource')}>
            {!stats.eventsTotal ? (
              <Empty title={t('rep.noData')} />
            ) : (
              <div className="h-[170px]" role="img" aria-label={t('rep.bySource')}>
                <ResponsiveContainer>
                  <BarChart data={srcData} layout="vertical" margin={{ top: 4, right: 40, bottom: 0, left: 8 }} barCategoryGap={6}>
                    <CartesianGrid {...GRID} vertical horizontal={false} />
                    <XAxis type="number" {...AXIS} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" {...AXIS} width={150} />
                    <Tooltip {...TOOLTIP} formatter={(v) => [v, t('ai.events')]} />
                    <Bar dataKey="n" radius={[0, 4, 4, 0]} maxBarSize={22}>
                      {srcData.map((d) => (
                        <Cell key={d.key} fill={SOURCE_COLOR[d.key]} />
                      ))}
                      <LabelList dataKey="n" position="right" fill="#F5F7FA" fontSize={11} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Panel>
          <Panel title={t('rep.bySeverity')} actions={<KindBadge kind="rule" />}>
            {!inc.created ? (
              <Empty title={t('inc.none')} hint={t('inc.noneHint')} />
            ) : (
              <>
                <div className="h-[150px]" role="img" aria-label={t('rep.bySeverity')}>
                  <ResponsiveContainer>
                    <BarChart data={sevData} margin={{ top: 14, right: 8, bottom: 0, left: -18 }}>
                      <CartesianGrid {...GRID} />
                      <XAxis dataKey="name" {...AXIS} />
                      <YAxis {...AXIS} allowDecimals={false} />
                      <Tooltip {...TOOLTIP} formatter={(v) => [v, t('nav.incidents')]} />
                      <Bar dataKey="n" radius={[4, 4, 0, 0]} maxBarSize={40}>
                        {sevData.map((d) => (
                          <Cell key={d.key} fill={SEVERITY_COLOR[d.key]} />
                        ))}
                        <LabelList dataKey="n" position="top" fill="#F5F7FA" fontSize={11} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SEVERITIES.map((s) => (
                    <span key={s} className="inline-flex items-center gap-1.5 text-[12px]">
                      <SeverityBadge severity={s} /> <span className="font-mono">{inc.bySeverity[s]}</span>
                    </span>
                  ))}
                </div>
              </>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={t('rep.credentials')} actions={<KindBadge kind="synthetic" />}>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
            <dt className="text-muted">{t('id.registered')}</dt>
            <dd className="font-mono">{personnel.length}</dd>
            {(['active', 'expired', 'revoked', 'suspended'] as const).map((st) => (
              <div key={st} className="contents">
                <dt className="ps-3 text-muted">{t(`cred.${st}`)}</dt>
                <dd className="font-mono">{credStatus[st]}</dd>
              </div>
            ))}
            <dt className="mt-2 text-muted">{t('ver.granted')}</dt>
            <dd className="mt-2 font-mono">{ver.granted}</dd>
            <dt className="text-muted">{t('ver.denied')}</dt>
            <dd className="font-mono">{ver.denied}</dd>
            <dt className="text-muted">{t('ver.error')}</dt>
            <dd className="font-mono">{ver.error}</dd>
          </dl>
          <p className="mb-1 mt-3 border-t border-line pt-3 text-[12.5px] text-muted">{t('rep.byReason')}</p>
          {!verTotal ? (
            <p className="text-[12.5px] text-dim">{t('id.noVer')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {Object.entries(ver.byReason)
                .sort((a, b) => b[1] - a[1])
                .map(([r, n]) => (
                  <li key={r} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 text-[12.5px]">
                    <span>{t(`reason.${r as 'ok'}`)}</span>
                    <Meter value={n / verTotal} color={r === 'ok' ? '#22C55E' : '#e24d8b'} width="w-16" label={r} />
                    <span className="w-8 text-end font-mono">{n}</span>
                  </li>
                ))}
            </ul>
          )}
        </Panel>

        <Panel title={t('rep.incidentResolution')} actions={<KindBadge kind="rule" />}>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
            <dt className="text-muted">{t('rep.incidentsCreated')}</dt>
            <dd className="font-mono">{inc.created}</dd>
            <dt className="text-muted">{t('istatus.acknowledged')}</dt>
            <dd className="font-mono">{inc.acknowledged}</dd>
            <dt className="text-muted">{t('istatus.investigated')}</dt>
            <dd className="font-mono">{inc.investigated}</dd>
            <dt className="text-muted">{t('istatus.closed')}</dt>
            <dd className="font-mono">{inc.closed}</dd>
            <dt className="text-muted">{t('rep.resolutionRate')}</dt>
            <dd className="font-mono">{fmtPct(inc.created ? inc.closed / inc.created : null)}</dd>
            <dt className="text-muted">{t('inc.mtta')}</dt>
            <dd className="font-mono">{inc.ackCount ? fmtDuration(inc.ackTimeSum / inc.ackCount) : '—'}</dd>
            <dt className="text-muted">{t('inc.mttr')}</dt>
            <dd className="font-mono">{inc.resolveCount ? fmtDuration(inc.resolveTimeSum / inc.resolveCount) : '—'}</dd>
          </dl>
          <p className="mb-1 mt-3 border-t border-line pt-3 text-[12.5px] text-muted">{t('rep.byResolution')}</p>
          <ul className="flex flex-col gap-1 text-[12.5px]">
            {RESOLUTIONS.map((r) => (
              <li key={r} className="flex justify-between">
                <span>{t(`res.${r}`)}</span>
                <span className="font-mono">{resolutions[r]}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={t('rep.aiMetrics')} actions={<KindBadge kind="ml" />}>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-[13px]">
            <dt className="text-muted">{t('ai.analyzed')}</dt>
            <dd className="font-mono">{fmtNum(analyzed)}</dd>
            <dt className="text-muted">{t('ai.liveAgreement')}</dt>
            <dd className="font-mono">{fmtPct(analyzed ? agree / analyzed : null)}</dd>
            <dt className="text-muted">{t('ai.anomalies')}</dt>
            <dd className="font-mono">{stats.anomalies}</dd>
            <dt className="text-muted">{t('rep.macroRecall')}</dt>
            <dd className="font-mono">
              {(() => {
                const r = perClass.filter((p) => p.recall !== null)
                return r.length ? fmtPct(r.reduce((a, p) => a + (p.recall as number), 0) / r.length) : '—'
              })()}
            </dd>
          </dl>
          <p className="mb-1 mt-3 border-t border-line pt-3 text-[12.5px] text-muted">{t('rep.byEngine')}</p>
          {!Object.keys(stats.byEngine).length ? (
            <p className="text-[12.5px] text-dim">{t('ai.noAnalyses')}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {Object.entries(stats.byEngine).map(([e, n]) => (
                <li key={e} className="flex items-center justify-between gap-2 text-[12.5px]">
                  <KindBadge kind="ml" engine={e as never} />
                  <span className="font-mono">{fmtNum(n)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11.5px] text-dim">{t('rep.aiNote')}</p>
        </Panel>
      </div>

      <Panel title={t('rep.availabilityTable')} actions={<KindBadge kind="synthetic" />} bodyClassName="overflow-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('common.id')}</th>
              <th>{t('common.type')}</th>
              <th>{t('common.status')}</th>
              <th>{t('common.health')}</th>
              <th>{t('gs.battery')}</th>
              <th>{t('rep.uptime')}</th>
              <th>{t('rep.observed')}</th>
            </tr>
          </thead>
          <tbody>
            {devices.map((d) => (
              <tr key={d.id}>
                <td className="font-mono">{d.id}</td>
                <td>{d.type}</td>
                <td>
                  <DeviceStatusTag status={d.status} />
                </td>
                <td>
                  <Meter value={d.health} label={t('common.health')} width="w-16" />
                </td>
                <td className="font-mono">{d.battery !== undefined ? `${d.battery.toFixed(0)}%` : t('rep.mainsPower')}</td>
                <td className="font-mono">{fmtPct(d.uptime)}</td>
                <td className="font-mono">{fmtDuration(d.observed * 1000)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}
