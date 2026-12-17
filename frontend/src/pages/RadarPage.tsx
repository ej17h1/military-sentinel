import { Power, PowerOff } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { RadarScope } from '../components/radar/RadarScope'
import { Button, CategoryTag, DeviceStatusTag, Empty, KindBadge, Meter, Panel, SeverityBadge } from '../components/ui'
import { useT } from '../i18n'
import { fmtDuration, fmtTime } from '../lib/format'
import { bearing, distance } from '../sim/world'
import { useSim } from '../store/useSim'

export function RadarPage() {
  const t = useT()
  const radar = useSim((s) => s.radar)
  const events = useSim((s) => s.events)
  const simTime = useSim((s) => s.simTime)
  const dropoutUntil = useSim((s) => s.radarDropoutUntil)
  const setRadarEnabled = useSim((s) => s.setRadarEnabled)
  const restore = useSim((s) => s.restoreDevice)
  const [sel, setSel] = useState<string | null>(null)
  const detections = useMemo(() => events.filter((e) => e.source === 'radar'), [events])
  const labels = useMemo(() => ({ standby: t('radar.standby'), degraded: t('radar.degraded'), offline: t('radar.offline') }), [t])
  // one row per clutter patch, one row per real track
  const tracks = useMemo(() => {
    const seen = new Set<string>()
    return radar.contacts.filter((c) => {
      if (c.kind !== 'radar_env_interference') return true
      if (seen.has(c.eventId)) return false
      seen.add(c.eventId)
      return true
    })
  }, [radar.contacts])
  const selTrack = radar.contacts.find((c) => c.id === sel)
  const selEvent = selTrack ? events.find((e) => e.id === selTrack.eventId) : undefined

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
      <Panel
        hud
        title={t('radar.scope')}
        code={`${radar.id} · ${t('radar.range')}\u200E ${radar.range} m · ${radar.periodS}s/rev`}
        actions={<KindBadge kind="synthetic" />}
        bodyClassName="p-3"
        className="min-h-[560px]"
      >
        <div className="flex h-[calc(100%-4px)] min-h-[520px] flex-col gap-2">
          <div className="relative min-h-0 flex-1">
            <RadarScope selected={sel} onSelect={setSel} labels={labels} />
          </div>
          <div className="flex flex-wrap gap-3 text-[11.5px] text-muted">
            {(
              [
                ['#FF6A00', 'sub.radar_unknown_moving'],
                ['#00D9FF', 'sub.radar_vehicle_like'],
                ['#00a888', 'sub.radar_env_interference'],
                ['#d28e05', 'sub.radar_fault'],
              ] as const
            ).map(([c, k]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: c }} />
                {t(k)}
              </span>
            ))}
          </div>
        </div>
      </Panel>

      <div className="flex min-w-0 flex-col gap-4">
        <Panel
          title={t('radar.status')}
          actions={
            radar.enabled ? (
              <Button variant="danger" size="sm" icon={<PowerOff size={14} />} onClick={() => setRadarEnabled(false)}>
                {t('radar.stop')}
              </Button>
            ) : (
              <Button variant="primary" size="sm" icon={<Power size={14} />} onClick={() => setRadarEnabled(true)}>
                {t('radar.start')}
              </Button>
            )
          }
        >
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-[13px]">
            <span className="text-muted">{t('common.status')}</span>
            <DeviceStatusTag status={radar.status} />
            <span className="text-muted">{t('common.health')}</span>
            <Meter value={radar.health} />
            <span className="text-muted">{t('radar.sweeps')}</span>
            <span className="font-mono">{radar.sweepCount}</span>
            <span className="text-muted">{t('radar.tracks')}</span>
            <span className="font-mono">{radar.enabled ? tracks.length : 0}</span>
            <span className="text-muted">{t('radar.detections')}</span>
            <span className="font-mono">{detections.length}</span>
            {simTime < dropoutUntil && (
              <>
                <span className="text-muted">{t('radar.dropout')}</span>
                <span className="font-mono text-warn">{fmtDuration(dropoutUntil - simTime)}</span>
              </>
            )}
          </div>
          {radar.health < 0.7 && (
            <Button className="mt-3" size="sm" variant="success" onClick={() => restore(radar.id)}>
              {t('dev.restore')}
            </Button>
          )}
          <p className="mt-3 text-[12px] text-muted">{t('radar.explain')}</p>
        </Panel>

        <Panel title={t('radar.trackTable')} bodyClassName="max-h-[230px] overflow-y-auto">
          {!radar.enabled || !tracks.length ? (
            <Empty title={radar.enabled ? t('radar.noTracks') : t('radar.standby')} hint={radar.enabled ? t('radar.noTracksHint') : t('radar.standbyHint')} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('radar.track')}</th>
                  <th>{t('radar.localLabel')}</th>
                  <th>{t('radar.rangeBearing')}</th>
                  <th>{t('radar.speed')}</th>
                  <th>{t('radar.age')}</th>
                </tr>
              </thead>
              <tbody>
                {tracks.map((c) => (
                  <tr key={c.id} data-selected={sel === c.id} onClick={() => setSel(c.id)} className="cursor-pointer">
                    <td className="font-mono">{c.id}</td>
                    <td>{t(`sub.${c.kind}`)}</td>
                    <td className="font-mono">
                      {Math.round(distance(c, radar))} m / {String(Math.round(bearing(radar, c))).padStart(3, '0')}°
                    </td>
                    <td className="font-mono">{Math.hypot(c.vx, c.vy).toFixed(1)} m/s</td>
                    <td className="font-mono">{fmtDuration(simTime - c.spawnedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        {selTrack && selEvent && (
          <Panel title={`${t('radar.track')} ${selTrack.id}`} code={selEvent.id}>
            <div className="grid grid-cols-2 gap-y-1.5 text-[13px]">
              <span className="text-muted">{t('ai.predicted')}</span>
              <span className="flex items-center gap-2">
                {selEvent.analysis ? <CategoryTag category={selEvent.analysis.category} /> : t('pipe.analyzing')}
                {selEvent.analysis && <span className="font-mono text-muted">{(selEvent.analysis.confidence * 100).toFixed(0)}%</span>}
              </span>
              <span className="text-muted">{t('common.severity')}</span>
              <span>{selEvent.severity ? <SeverityBadge severity={selEvent.severity} /> : '—'}</span>
              <span className="text-muted">{t('fusion.group')}</span>
              <span className="font-mono">{selEvent.clusterId ? <Link className="text-cyan hover:underline" to={`/fusion?id=${selEvent.clusterId}`}>{selEvent.clusterId}</Link> : '—'}</span>
            </div>
          </Panel>
        )}

        <Panel title={t('radar.sweepLog')} bodyClassName="max-h-[180px] overflow-y-auto px-4 py-2">
          {!radar.sweepLog.length ? (
            <Empty title={t('radar.noSweeps')} hint={t('radar.noSweepsHint')} />
          ) : (
            <ul className="divide-y divide-line font-mono text-[12px]">
              {radar.sweepLog.slice(0, 20).map((w) => (
                <li key={w.n} className="flex justify-between py-1">
                  <span className="text-muted">
                    #{w.n} · {fmtTime(w.ts)}
                  </span>
                  <span className={w.contacts ? 'text-cyan' : 'text-dim'}>{w.contacts ? t('radar.contacts', { n: w.contacts }) : t('radar.noDetection')}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title={t('radar.history')} className="xl:col-span-2" actions={<KindBadge kind="ml" />} bodyClassName="max-h-[360px] overflow-y-auto">
        {!detections.length ? (
          <Empty title={t('radar.noDetections')} hint={t('radar.noDetectionsHint')} />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('common.id')}</th>
                <th>{t('common.time')}</th>
                <th>{t('radar.localLabel')}</th>
                <th>{t('radar.rangeBearing')}</th>
                <th>{t('ai.predicted')}</th>
                <th>{t('ai.confidence')}</th>
                <th>{t('pipe.status')}</th>
                <th>{t('nav.incidents')}</th>
              </tr>
            </thead>
            <tbody>
              {detections.slice(0, 150).map((e) => (
                <tr key={e.id}>
                  <td className="font-mono">{e.id}</td>
                  <td className="font-mono">{fmtTime(e.ts)}</td>
                  <td>{t(`sub.${e.subtype}`)}</td>
                  <td className="font-mono">
                    {Math.round(distance(e, radar))} m / {String(Math.round(bearing(radar, e))).padStart(3, '0')}°
                  </td>
                  <td>{e.analysis ? <CategoryTag category={e.analysis.category} /> : <span className="text-muted">{t(`pipe.${e.status}`)}</span>}</td>
                  <td className="font-mono">{e.analysis ? `${(e.analysis.confidence * 100).toFixed(0)}%` : '—'}</td>
                  <td>{t(`pipe.${e.status}`)}</td>
                  <td className="font-mono">{e.incidentId ? <Link className="text-cyan hover:underline" to={`/incidents?id=${e.incidentId}`}>{e.incidentId}</Link> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}
