import { Wrench, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CameraFeed, type FeedLabels } from '../components/camera/CameraFeed'
import { Button, CategoryTag, cx, DeviceStatusTag, Empty, KindBadge, Meter, Panel, SeverityBadge } from '../components/ui'
import { useT } from '../i18n'
import { fmtTime } from '../lib/format'
import { gridRef } from '../sim/world'
import { useSim } from '../store/useSim'
import { CATEGORIES, type Category, type EventSubtype } from '../types'

const SUBS: EventSubtype[] = ['cam_person', 'cam_vehicle', 'cam_environmental', 'cam_unknown', 'cam_signal_fault']

export function useFeedLabels(): FeedLabels {
  const t = useT()
  return useMemo(
    () => ({
      noSignal: t('cam.noSignal'),
      degraded: t('cam.degraded'),
      synthetic: t('cam.syntheticFeed'),
      noActivity: t('cam.noActivity'),
      sub: Object.fromEntries(SUBS.map((s) => [s, t(`sub.${s}`)])),
      cat: Object.fromEntries(CATEGORIES.map((c) => [c, t(`cat.${c}`)])),
    }),
    [t],
  )
}

export function CamerasPage() {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const cameras = useSim((s) => s.cameras)
  const events = useSim((s) => s.events)
  const restore = useSim((s) => s.restoreDevice)
  const labels = useFeedLabels()
  const selected = params.get('cam') ?? cameras[0]?.id
  const cam = cameras.find((c) => c.id === selected)
  const [cat, setCat] = useState<Category>('unknown')
  const history = useMemo(() => events.filter((e) => e.source === 'camera' && e.sensorId === selected), [events, selected])
  const lastByCam = useMemo(() => {
    const m = new Map<string, (typeof events)[number]>()
    for (const e of events) if (e.source === 'camera' && !m.has(e.sensorId)) m.set(e.sensorId, e)
    return m
  }, [events])

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
        {cameras.map((c) => {
          const last = lastByCam.get(c.id)
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setParams({ cam: c.id })}
              className={cx('panel group flex flex-col overflow-hidden text-start transition-colors', selected === c.id ? 'border-orange/70' : 'hover:border-cyan/40')}
              aria-pressed={selected === c.id}
            >
              <div className="aspect-video w-full">
                <CameraFeed cameraId={c.id} labels={labels} />
              </div>
              <div className="flex items-center gap-3 px-3 py-2 text-[12.5px]">
                <span className="font-mono text-ink">{c.id}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{c.name}</span>
                <DeviceStatusTag status={c.status} />
              </div>
              <div className="flex items-center gap-3 border-t border-line px-3 py-1.5 text-[12px] text-muted">
                <span>{t('common.health')}</span>
                <Meter value={c.health} width="w-16" />
                <span className="ms-auto truncate">
                  {c.activity ? t(`sub.${c.activity.kind}`) : t('cam.noActivity')}
                  {last && ` · ${fmtTime(last.ts)}`}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      {cam && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(340px,1fr)]">
          <Panel title={`${cam.id} · ${cam.name}`} code={gridRef(cam)} actions={<KindBadge kind="synthetic" />} bodyClassName="p-3">
            <div className="aspect-video w-full">
              <CameraFeed cameraId={cam.id} large labels={labels} />
            </div>
            <p className="mt-2 text-[12px] text-muted">{t('cam.disclaimer')}</p>
          </Panel>
          <div className="flex flex-col gap-4">
            <Panel title={t('cam.details')}>
              <div className="grid grid-cols-2 gap-y-2 text-[13px]">
                <span className="text-muted">{t('common.status')}</span>
                <DeviceStatusTag status={cam.status} />
                <span className="text-muted">{t('common.health')}</span>
                <Meter value={cam.health} />
                <span className="text-muted">{t('cam.heading')}</span>
                <span className="font-mono">
                  {String(cam.heading).padStart(3, '0')}° · FOV {cam.fov}° · {cam.range} m
                </span>
                <span className="text-muted">{t('cam.activity')}</span>
                <span>{cam.activity ? t(`sub.${cam.activity.kind}`) : t('cam.noActivity')}</span>
                <span className="text-muted">{t('cam.events')}</span>
                <span className="font-mono">{history.length}</span>
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <label className="flex flex-col gap-1 text-[12px] text-muted">
                  {t('sim.category')}
                  <select className="field" value={cat} onChange={(e) => setCat(e.target.value as Category)}>
                    {(['normal', 'unknown', 'environmental', 'malfunction'] as Category[]).map((c) => (
                      <option key={c} value={c}>
                        {t(`cat.${c}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <CameraTestButton cameraId={cam.id} category={cat} />
                {cam.health < 0.7 && (
                  <Button variant="success" icon={<Wrench size={14} />} onClick={() => restore(cam.id)}>
                    {t('dev.restore')}
                  </Button>
                )}
              </div>
            </Panel>
            <Panel title={t('cam.history')} bodyClassName="max-h-[330px] overflow-y-auto">
              {!history.length ? (
                <Empty title={t('cam.noHistory')} hint={t('cam.noHistoryHint')} />
              ) : (
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('common.time')}</th>
                      <th>{t('cam.localLabel')}</th>
                      <th>{t('ai.predicted')}</th>
                      <th>{t('common.severity')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.slice(0, 80).map((e) => (
                      <tr key={e.id}>
                        <td className="font-mono">{fmtTime(e.ts)}</td>
                        <td>{t(`sub.${e.subtype}`)}</td>
                        <td>
                          {e.analysis ? (
                            <span className="flex items-center gap-2">
                              <CategoryTag category={e.analysis.category} />
                              <span className="font-mono text-muted">{(e.analysis.confidence * 100).toFixed(0)}%</span>
                            </span>
                          ) : (
                            t(`pipe.${e.status}`)
                          )}
                        </td>
                        <td>
                          {e.incidentId ? (
                            <Link to={`/incidents?id=${e.incidentId}`}>{e.severity && <SeverityBadge severity={e.severity} />}</Link>
                          ) : e.severity ? (
                            <SeverityBadge severity={e.severity} />
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}

function CameraTestButton({ cameraId, category }: { cameraId: string; category: Category }) {
  const t = useT()
  const trigger = useSim((s) => s.triggerCamera)
  return (
    <Button variant="primary" icon={<Zap size={14} />} onClick={() => trigger(cameraId, category)}>
      {t('cam.testEvent')}
    </Button>
  )
}
