import { CloudRain, Thermometer, Wind, Wrench, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { SiteMap2D } from '../components/map/SiteMap2D'
import { Button, CategoryTag, DeviceStatusTag, Empty, KindBadge, Meter, Panel, Stat } from '../components/ui'
import { useT } from '../i18n'
import { fmtDuration, fmtTime } from '../lib/format'
import { gridRef } from '../sim/world'
import { useSim } from '../store/useSim'
import type { Category, GroundSensor } from '../types'

function Spark({ values, color = '#9887ef', width = 96, height = 26 }: { values: number[]; color?: string; width?: number; height?: number }) {
  if (values.length < 2) return <span className="text-[11px] text-dim">—</span>
  const max = Math.max(...values, 1)
  const min = Math.min(...values, 0)
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - ((v - min) / (max - min || 1)) * (height - 2) - 1}`).join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" style={{ maxWidth: '100%' }} aria-hidden className="overflow-visible">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

export function readingText(g: GroundSensor, t: ReturnType<typeof useT>): string {
  const r = g.reading
  if (g.status === 'offline') return t('gs.noData')
  if (g.type === 'motion') return `${t('gs.motionIndex')} ${r.motionIndex ?? 0}`
  if (g.type === 'vibration') return `${(r.vibrationMg ?? 0).toFixed(1)} mg RMS`
  return `${r.windMps?.toFixed(1)} m/s · ${r.temperatureC?.toFixed(1)} °C · ${r.rainMmh?.toFixed(1)} mm/h`
}

export function SensorsPage() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const sensors = useSim((s) => s.sensors)
  const env = useSim((s) => s.environment)
  const events = useSim((s) => s.events)
  const simTime = useSim((s) => s.simTime)
  const trigger = useSim((s) => s.triggerSensor)
  const restore = useSim((s) => s.restoreDevice)
  const selectedId = params.get('id') ?? sensors[0].id
  const sel = sensors.find((g) => g.id === selectedId) ?? sensors[0]
  const [cat, setCat] = useState<Category>('unknown')
  const [msg, setMsg] = useState<string | null>(null)
  const sensorEvents = useMemo(() => events.filter((e) => e.source === 'ground' && e.sensorId === sel.id), [events, sel.id])
  const online = sensors.filter((g) => g.status === 'online').length
  const degraded = sensors.filter((g) => g.status === 'degraded').length
  const offline = sensors.filter((g) => g.status === 'offline').length

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t('gs.online')} value={`${online}/${sensors.length}`} accent="#22C55E" />
        <Stat label={t('gs.degradedOffline')} value={`${degraded} / ${offline}`} accent={offline ? '#EF4444' : '#F59E0B'} />
        <Stat label={t('env.wind')} value={`${env.windMps.toFixed(1)} m/s`} icon={<Wind size={14} />} accent="#00a888" />
        <Stat label={t('env.rain')} value={`${env.rainMmh.toFixed(1)} mm/h`} icon={<CloudRain size={14} />} accent="#338ced" detail={`${t('env.visibility')} ${env.visibilityKm.toFixed(1)} km`} />
        <Stat label={t('env.temperature')} value={`${env.temperatureC.toFixed(1)} °C`} icon={<Thermometer size={14} />} detail={`${t('env.humidity')} ${Math.round(env.humidityPct)}% · ${t('env.weatherIndex')} ${env.weatherIndex.toFixed(2)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Panel title={t('gs.map')} actions={<KindBadge kind="synthetic" />} bodyClassName="p-2">
          <div className="aspect-[1.1] w-full">
            <SiteMap2D selected={sel.id} onSelect={(s) => s.kind === 'sensor' && setParams({ id: s.id })} showCameras={false} />
          </div>
        </Panel>
        <Panel title={t('gs.table')} bodyClassName="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('common.id')}</th>
                <th>{t('common.type')}</th>
                <th>{t('common.status')}</th>
                <th>{t('gs.reading')}</th>
                <th>{t('gs.trend')}</th>
                <th>{t('gs.battery')}</th>
                <th>{t('gs.lastUpdate')}</th>
              </tr>
            </thead>
            <tbody>
              {sensors.map((g) => (
                <tr key={g.id} data-selected={g.id === sel.id} className="cursor-pointer" onClick={() => setParams({ id: g.id })}>
                  <td className="font-mono">{g.id}</td>
                  <td>{t(`gs.${g.type}`)}</td>
                  <td>
                    <DeviceStatusTag status={g.status} />
                  </td>
                  <td className="whitespace-nowrap font-mono text-[12px]">{readingText(g, t)}</td>
                  <td>
                    <Spark values={g.history} />
                  </td>
                  <td>
                    <Meter value={g.battery / 100} width="w-14" />
                  </td>
                  <td className="font-mono text-[12px] text-muted">{fmtDuration(simTime - g.lastUpdate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <Panel title={`${sel.id} · ${sel.name}`} code={gridRef(sel)}>
          <div className="grid grid-cols-2 gap-y-2 text-[13px]">
            <span className="text-muted">{t('common.type')}</span>
            <span>{t(`gs.${sel.type}`)}</span>
            <span className="text-muted">{t('common.status')}</span>
            <DeviceStatusTag status={sel.status} />
            <span className="text-muted">{t('common.health')}</span>
            <Meter value={sel.health} />
            <span className="text-muted">{t('gs.battery')}</span>
            <Meter value={sel.battery / 100} />
            <span className="text-muted">{t('gs.reading')}</span>
            <span className="font-mono">{readingText(sel, t)}</span>
            <span className="text-muted">{t('gs.sector')}</span>
            <span>{t(`sector.${sel.sector}`)}</span>
            <span className="text-muted">{t('gs.lastEvent')}</span>
            <span className="font-mono">{sel.lastEventAt ? fmtTime(sel.lastEventAt) : '—'}</span>
          </div>
          <div className="mt-3">
            <Spark values={sel.history} width={360} height={56} />
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <label className="flex flex-col gap-1 text-[12px] text-muted">
              {t('gs.simulateAs')}
              <select className="field" value={cat} onChange={(e) => setCat(e.target.value as Category)}>
                {(['unknown', 'environmental', 'normal', 'malfunction'] as Category[]).map((c) => (
                  <option key={c} value={c}>
                    {t(`cat.${c}`)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="primary"
              icon={<Zap size={14} />}
              onClick={() => setMsg(trigger(sel.id, cat) ? t('gs.triggered', { id: sel.id }) : t('gs.triggerFailed', { id: sel.id }))}
            >
              {t('gs.trigger')}
            </Button>
            {(sel.health < 0.7 || sel.battery < 30) && (
              <Button variant="success" icon={<Wrench size={14} />} onClick={() => restore(sel.id)}>
                {t('dev.restore')}
              </Button>
            )}
          </div>
          {msg && (
            <p className="mt-2 text-[12.5px] text-muted" role="status">
              {msg}
            </p>
          )}
        </Panel>
        <Panel title={t('gs.events')} bodyClassName="max-h-[340px] overflow-y-auto">
          {!sensorEvents.length ? (
            <Empty title={t('gs.noEvents')} hint={t('gs.noEventsHint')} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.id')}</th>
                  <th>{t('common.time')}</th>
                  <th>{t('cam.localLabel')}</th>
                  <th>{t('ai.predicted')}</th>
                  <th>{t('fusion.quality')}</th>
                  <th>{t('nav.incidents')}</th>
                </tr>
              </thead>
              <tbody>
                {sensorEvents.slice(0, 60).map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono">{e.id}</td>
                    <td className="font-mono">{fmtTime(e.ts)}</td>
                    <td>{t(`sub.${e.subtype}`)}</td>
                    <td>{e.analysis ? <CategoryTag category={e.analysis.category} /> : t(`pipe.${e.status}`)}</td>
                    <td className="font-mono">{(e.quality * 100).toFixed(0)}%</td>
                    <td className="font-mono">{e.incidentId ? <Link className="text-cyan hover:underline" to={`/incidents?id=${e.incidentId}`}>{e.incidentId}</Link> : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  )
}
