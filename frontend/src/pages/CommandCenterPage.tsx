import { Activity, Camera, CheckCircle2, IdCard, Radar, Radio, Siren, TriangleAlert } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, GRID, TOOLTIP } from '../components/charts'
import { SiteView } from '../components/three/SiteView'
import { CategoryTag, cx, Dot, Empty, KindBadge, Panel, SeverityBadge, SourceTag } from '../components/ui'
import { useT, useTx } from '../i18n'
import { activityText } from '../lib/activity'
import { CATEGORY_COLOR, SOURCE_COLOR } from '../lib/colors'
import { fmtPct, fmtTime } from '../lib/format'
import { systemMonitors, windowStats } from '../lib/summary'
import { usesBackendInference } from '../sim/engine'
import { SEVERITY_RANK } from '../sim/incidents'
import { useSim } from '../store/useSim'
import { CATEGORIES, SOURCES } from '../types'

function Tile({ label, value, detail, icon, accent, to }: { label: string; value: React.ReactNode; detail?: React.ReactNode; icon: React.ReactNode; accent: string; to: string }) {
  return (
    <Link to={to} className="panel group relative flex min-w-0 flex-col gap-1 overflow-hidden px-4 py-3 transition-colors hover:border-line-strong">
      <span aria-hidden className="absolute inset-y-3 start-0 w-[3px] rounded-e" style={{ background: accent }} />
      <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-muted group-hover:text-ink">
        <span className="shrink-0">{icon}</span>
        <span className="truncate" title={label}>
          {label}
        </span>
      </span>
      <span className="font-display text-[28px] font-semibold leading-none tracking-tight">{value}</span>
      {detail && <span className="truncate text-[12px] text-muted">{detail}</span>}
    </Link>
  )
}

export function CommandCenterPage() {
  const t = useT()
  const tx = useTx()
  const state = useSim()
  const { cameras, sensors, radar, personnel, incidents, events, stats, timeline, activity, scenarioId, running, backend, settings } = state

  const devices = [...cameras, ...sensors]
  const activeDevices = devices.filter((d) => d.status !== 'offline').length + (radar.enabled && radar.status !== 'offline' ? 1 : 0)
  const totalDevices = devices.length + 1
  const activeCreds = personnel.filter((p) => p.status === 'active' && p.expiresAt >= state.simTime).length
  const alerts = useMemo(
    () => incidents.filter((i) => i.status === 'new').sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.createdAt - a.createdAt),
    [incidents],
  )
  const monitors = systemMonitors(state)
  const failing = monitors.filter((m) => !m.ok)
  const w = windowStats(state, 120_000)
  const backendInf = usesBackendInference(state)
  const chartData = timeline.slice(-40).map((b) => ({ ...b, label: fmtTime(b.t).slice(0, 8) }))
  const recent = events.slice(0, 10)

  const modules: { key: string; to: string; ok: boolean; text: string }[] = [
    { key: 'nav.radar', to: '/radar', ok: radar.enabled && radar.status === 'online', text: radar.enabled ? t(`dev.${radar.status}`) : t('dev.standby') },
    { key: 'nav.cameras', to: '/cameras', ok: cameras.every((c) => c.status === 'online'), text: t('cc.devicesOnline', { n: cameras.filter((c) => c.status === 'online').length, total: cameras.length }) },
    { key: 'nav.sensors', to: '/sensors', ok: sensors.every((c) => c.status === 'online'), text: t('cc.devicesOnline', { n: sensors.filter((c) => c.status === 'online').length, total: sensors.length }) },
    { key: 'nav.identity', to: '/sentinel-id', ok: true, text: t('cc.credActive', { n: activeCreds }) },
    { key: 'nav.ai', to: '/ai', ok: true, text: backendInf ? `scikit-learn · ${t(`alg.${settings.backendAlgorithm}`)}` : t('cc.browserModel') },
    { key: 'nav.fusion', to: '/fusion', ok: true, text: t('cc.openGroups', { n: state.clusters.filter((c) => c.status === 'open').length }) },
    { key: 'nav.incidents', to: '/incidents', ok: alerts.length <= 5, text: t('cc.awaiting', { n: alerts.length }) },
    { key: 'cc.backend', to: '/docs', ok: backend.status === 'online', text: backend.status === 'online' ? t('cc.backendOn') : t('cc.backendOff') },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(260px,1.2fr)_repeat(3,minmax(0,1fr))] 2xl:grid-cols-[minmax(280px,1.3fr)_repeat(6,minmax(0,1fr))]">
        <Link to="/simulation" className={cx('panel flex flex-col justify-center gap-1.5 px-4 py-3 transition-colors hover:border-line-strong', failing.length ? 'border-warn/40' : 'border-ok/30')}>
          <span className="flex items-center gap-2 text-[12.5px] text-muted">
            {failing.length ? <TriangleAlert size={15} className="text-warn" /> : <CheckCircle2 size={15} className="text-ok" />}
            {t('cc.systemStatus')}
          </span>
          <span className={cx('font-display text-[22px] font-semibold leading-tight', failing.length ? 'text-warn' : 'text-[#6ee79a]')}>
            {failing.length ? t('cc.degraded', { n: failing.length }) : t('cc.operational')}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-[12.5px]">
            <Dot color={running ? '#22C55E' : '#F59E0B'} pulse={running} />
            <span className="text-ink">{t(`scenario.${scenarioId}`)}</span>
            <span className="text-muted">· {running ? t('sim.running') : t('sim.paused')}</span>
          </span>
        </Link>
        <Tile to="/sensors" label={t('cc.activeSensors')} value={`${activeDevices}/${totalDevices}`} detail={t('cc.activeSensorsHint')} icon={<Radio size={14} />} accent="#9887ef" />
        <Tile to="/radar" label={t('cc.radarDetections')} value={stats.bySource.radar} detail={t('cc.tracksNow', { n: radar.contacts.length })} icon={<Radar size={14} />} accent={SOURCE_COLOR.radar} />
        <Tile to="/cameras" label={t('cc.cameraEvents')} value={stats.bySource.camera} detail={t('cc.camerasActive', { n: cameras.filter((c) => c.activity).length })} icon={<Camera size={14} />} accent={SOURCE_COLOR.camera} />
        <Tile to="/sentinel-id" label={t('cc.credentials')} value={personnel.length} detail={t('cc.credActive', { n: activeCreds })} icon={<IdCard size={14} />} accent={SOURCE_COLOR.credential} />
        <Tile to="/incidents" label={t('cc.activeAlerts')} value={alerts.length} detail={t('cc.openIncidents', { n: incidents.filter((i) => i.status !== 'closed').length })} icon={<Siren size={14} />} accent="#FF6A00" />
        <Tile to="/reports" label={t('cc.eventsTotal')} value={stats.eventsTotal} detail={t('cc.lastTwoMin', { n: w.recent.length })} icon={<Activity size={14} />} accent="#00D9FF" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel hud title={t('cc.siteTitle')} code="SIM-SITE · GRID SIM E/N" actions={<KindBadge kind="synthetic" />} bodyClassName="p-2" className="min-h-[540px]">
          <SiteView className="h-[calc(100%)] min-h-[500px]" compact />
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={t('cc.alerts')} actions={<span className="font-mono text-[12px] text-muted">{alerts.length}</span>} bodyClassName="max-h-[270px] overflow-auto p-2">
            {!alerts.length ? (
              <Empty title={t('cc.noAlerts')} hint={t('cc.noAlertsHint')} />
            ) : (
              <ul className="flex flex-col gap-1">
                {alerts.slice(0, 20).map((i) => (
                  <li key={i.id}>
                    <Link to={`/incidents?id=${i.id}`} className="alert-in grid grid-cols-[auto_1fr_auto] items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12.5px] hover:bg-panel-2">
                      <SeverityBadge severity={i.severity} />
                      <span className="min-w-0 truncate">
                        <span className="font-mono text-muted">{i.id}</span> {t(`cat.${i.category}`)} · {i.sensorId}
                      </span>
                      <span className="font-mono text-[11.5px] text-muted">{fmtTime(i.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={t('cc.aiSummary')} actions={<KindBadge kind="ml" engine={backendInf ? (`backend:${settings.backendAlgorithm}` as const) : 'browser:logistic_regression'} />}>
            {!w.analyzed ? (
              <Empty title={t('cc.aiIdle')} hint={t('cc.aiIdleHint')} />
            ) : (
              <div className="flex flex-col gap-3 text-[13px]">
                <p>
                  {t('cc.aiSentence', {
                    n: w.analyzed,
                    nonNormal: w.nonNormal,
                    anomalies: w.anomalies,
                    top: t(`cat.${w.top}`),
                  })}
                </p>
                <div className="flex h-2.5 overflow-hidden rounded-[2px]" role="img" aria-label={t('cc.aiMix')}>
                  {CATEGORIES.filter((c) => w.byCat[c]).map((c) => (
                    <span key={c} title={`${t(`cat.${c}`)}: ${w.byCat[c]}`} className="h-full border-e-2 border-panel last:border-e-0" style={{ width: `${(w.byCat[c] / w.analyzed) * 100}%`, background: CATEGORY_COLOR[c] }} />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                  {CATEGORIES.filter((c) => w.byCat[c]).map((c) => (
                    <span key={c} className="inline-flex items-center gap-1">
                      <CategoryTag category={c} /> <span className="font-mono text-muted">{w.byCat[c]}</span>
                    </span>
                  ))}
                </div>
                <p className="text-[12px] text-muted">
                  {t('cc.aiAgreement', { pct: fmtPct(w.agree / w.analyzed), conf: fmtPct(w.meanConf) })}
                </p>
                {failing.length > 0 && (
                  <ul className="flex flex-col gap-1 border-t border-line pt-2 text-[12px]">
                    {failing.map((m) => (
                      <li key={m.id} className="flex items-start gap-1.5 text-warn">
                        <TriangleAlert size={13} className="mt-0.5 shrink-0" />
                        <span>
                          {tx(m.key, m.params)} <KindBadge kind="rule" />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
        <Panel title={t('cc.timeline')} actions={<span className="text-[12px] text-muted">{t('cc.timelineHint')}</span>}>
          {chartData.length < 2 ? (
            <Empty title={t('cc.timelineEmpty')} hint={t('cc.timelineEmptyHint')} />
          ) : (
            <div className="h-[260px]">
              <ResponsiveContainer>
                <BarChart data={chartData} margin={{ top: 6, right: 6, bottom: 0, left: -22 }} barCategoryGap={2}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" minTickGap={40} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...TOOLTIP} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#8B97A8' }} />
                  {SOURCES.map((s, i) => (
                    <Bar
                      key={s}
                      dataKey={s}
                      name={t(`src.${s}`)}
                      stackId="a"
                      fill={SOURCE_COLOR[s]}
                      stroke="#111A27"
                      strokeWidth={1}
                      radius={i === SOURCES.length - 1 ? [3, 3, 0, 0] : 0}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title={t('cc.recent')} actions={<Link to="/fusion" className="text-[12px] text-cyan hover:underline">{t('cc.allEvents')}</Link>} bodyClassName="p-0">
          {!recent.length ? (
            <Empty title={t('fusion.noStream')} hint={t('fusion.noStreamHint')} />
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((e) => (
                <li key={e.id} className="grid grid-cols-[72px_1fr_auto] items-center gap-2 px-4 py-2 text-[12.5px]">
                  <span className="font-mono text-muted">{fmtTime(e.ts)}</span>
                  <span className="flex min-w-0 flex-col">
                    <SourceTag source={e.source} />
                    <span className="truncate text-[12px] text-muted">
                      {t(`sub.${e.subtype}`)} · {e.sensorId}
                    </span>
                  </span>
                  {e.analysis ? <CategoryTag category={e.analysis.category} /> : <span className="text-[12px] text-warn">{t(`pipe.${e.status}`)}</span>}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={t('cc.modules')} bodyClassName="p-2">
            <ul className="flex flex-col">
              {modules.map((m) => (
                <li key={m.key}>
                  <Link to={m.to} className="flex items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12.5px] hover:bg-panel-2">
                    <Dot color={m.ok ? '#22C55E' : '#F59E0B'} />
                    <span className="flex-1">{tx(m.key)}</span>
                    <span className="truncate text-muted">{m.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={t('cc.log')} bodyClassName="max-h-[200px] overflow-auto px-4 py-2">
            {!activity.length ? (
              <Empty title={t('simc.noActivity')} />
            ) : (
              <ol className="flex flex-col gap-1">
                {activity.slice(0, 14).map((a) => (
                  <li key={a.id} className="grid grid-cols-[72px_1fr] gap-2 text-[12px]">
                    <span className="font-mono text-muted">{fmtTime(a.ts)}</span>
                    <span className="min-w-0 truncate">{activityText(a, tx)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}
