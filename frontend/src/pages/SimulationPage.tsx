import { CloudRain, Database, Pause, Play, RotateCcw, Shuffle, Sparkles, Trash2, Zap } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, cx, Dot, Empty, Field, KindBadge, Meter, Panel, Segmented } from '../components/ui'
import { useT, useTx } from '../i18n'
import { activityText } from '../lib/activity'
import { SOURCE_COLOR } from '../lib/colors'
import { fmtDateTime, fmtDuration, fmtTime } from '../lib/format'
import { api } from '../services/api'
import type { CredentialKind } from '../sim/engine'
import { allowedCategories } from '../sim/profiles'
import { SCENARIO_ORDER, SCENARIOS } from '../sim/scenarios'
import { useSim } from '../store/useSim'
import { SOURCES, type ActivityEntry, type Category, type ScenarioId, type Source } from '../types'

const SPEEDS = [0.5, 1, 2, 4, 8]
const CRED_KINDS: CredentialKind[] = ['valid', 'expired', 'revoked', 'suspended', 'unknown', 'zone']
const KIND_COLOR: Record<ActivityEntry['kind'], string> = {
  system: '#8B97A8',
  scenario: '#FF6A00',
  operator: '#00D9FF',
  ai: '#9887ef',
  incident: '#EF4444',
  identity: '#e24d8b',
  sensor: '#d28e05',
}

function ScenarioCard({ id, active, onRun }: { id: ScenarioId; active: boolean; onRun: () => void }) {
  const t = useT()
  const sc = SCENARIOS[id]
  const total = Object.values(sc.rates).reduce((a, b) => a + b, 0)
  const faults = Object.keys(sc.faults).length + Object.keys(sc.readerFaults).length
  return (
    <article className={cx('flex flex-col gap-3 rounded-[6px] border p-4 transition-colors', active ? 'border-orange/70 bg-orange/[0.06]' : 'border-line bg-panel-2/40 hover:border-line-strong')}>
      <header className="flex items-start gap-2">
        <h3 className="flex-1 font-display text-[16px] font-semibold leading-snug">{t(`scenario.${id}`)}</h3>
        {active && (
          <span className="inline-flex items-center gap-1.5 text-[12px] text-orange">
            <Dot color="#FF6A00" pulse /> {t('simc.active')}
          </span>
        )}
      </header>
      <p className="text-[13px] text-muted">{t(`scdesc.${id}`)}</p>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-panel-3" aria-hidden>
        {SOURCES.map((s) => (
          <span key={s} style={{ width: `${(sc.rates[s] / total) * 100}%`, background: SOURCE_COLOR[s] }} className="h-full border-e-2 border-panel last:border-e-0" />
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
        {SOURCES.map((s) => (
          <div key={s} className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-muted">
              <Dot color={SOURCE_COLOR[s]} size={6} />
              {t(`src.${s}`)}
            </dt>
            <dd className="font-mono">{t('simc.perMin', { n: sc.rates[s] })}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[12px] text-dim">
        {sc.hotSectors.length ? t('simc.hotSectors', { list: sc.hotSectors.map((x) => t(`sector.${x}`)).join(', ') }) : t('simc.noHotSectors')}
        {faults > 0 && ` · ${t('simc.faults', { n: faults })}`}
        {` · ${t('simc.cycle', { n: sc.cycleS })}`}
      </p>
      <Button className="mt-auto" variant={active ? 'secondary' : 'primary'} size="sm" icon={active ? <RotateCcw size={14} /> : <Play size={14} />} onClick={onRun}>
        {active ? t('simc.restartScenario') : t('simc.runScenario')}
      </Button>
    </article>
  )
}

export function SimulationPage() {
  const t = useT()
  const tx = useTx()
  const running = useSim((s) => s.running)
  const speed = useSim((s) => s.speed)
  const scenarioId = useSim((s) => s.scenarioId)
  const simTime = useSim((s) => s.simTime)
  const startedAt = useSim((s) => s.scenarioStartedAt)
  const seed = useSim((s) => s.seed)
  const env = useSim((s) => s.environment)
  const cursor = useSim((s) => s.scriptCursor)
  const cycle = useSim((s) => s.scriptCycle)
  const activity = useSim((s) => s.activity)
  const cameras = useSim((s) => s.cameras)
  const sensors = useSim((s) => s.sensors)
  const radar = useSim((s) => s.radar)
  const counts = useSim((s) => `${s.events.length}|${s.incidents.length}|${s.verifications.length}|${s.clusters.length}`)
  const backendOnline = useSim((s) => s.backend.status === 'online')
  const a = useSim.getState()

  const [genSource, setGenSource] = useState<Source>('radar')
  const [genCat, setGenCat] = useState<Category>('unknown')
  const [credKind, setCredKind] = useState<CredentialKind>('expired')
  const [genCount, setGenCount] = useState(3)
  const [genMsg, setGenMsg] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetMsg, setResetMsg] = useState<string | null>(null)
  const [logFilter, setLogFilter] = useState<'all' | ActivityEntry['kind']>('all')

  const sc = SCENARIOS[scenarioId]
  const elapsedS = Math.max(0, (simTime - startedAt) / 1000)
  const tIn = elapsedS - cycle * sc.cycleS
  const nextStep = sc.script[cursor]
  const cats = allowedCategories(genSource).filter((c) => c !== 'credential_failure')
  const [nEvents, nInc, nVer, nClusters] = counts.split('|').map(Number)
  const degraded = useMemo(
    () => [...cameras, ...sensors, ...(radar.status !== 'online' && radar.enabled ? [radar] : [])].filter((d) => d.status === 'degraded' || d.status === 'offline'),
    [cameras, sensors, radar],
  )
  const log = useMemo(() => (logFilter === 'all' ? activity : activity.filter((x) => x.kind === logFilter)).slice(0, 120), [activity, logFilter])

  const runScenario = (id: ScenarioId) => {
    a.setScenario(id)
    a.setRunning(true)
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t('simc.controls')} actions={<KindBadge kind="synthetic" />}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <div className="flex items-center gap-2">
            {running ? (
              <Button variant="secondary" icon={<Pause size={15} />} onClick={() => a.setRunning(false)}>
                {t('sim.pause')}
              </Button>
            ) : (
              <Button variant="primary" icon={<Play size={15} />} onClick={() => a.setRunning(true)}>
                {t('sim.start')}
              </Button>
            )}
            <Button icon={<RotateCcw size={15} />} onClick={() => a.resetSimulation()} title={t('simc.resetHint')}>
              {t('simc.reset')}
            </Button>
          </div>
          <div className="flex items-center gap-2 text-[12.5px] text-muted">
            <span>{t('simc.speed')}</span>
            <Segmented label={t('simc.speed')} value={String(speed)} onChange={(v) => a.setSpeed(Number(v))} options={SPEEDS.map((x) => ({ value: String(x), label: `${x}×` }))} />
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-[12.5px]">
            <div>
              <dt className="text-muted">{t('top.simClock')}</dt>
              <dd className="font-mono">{fmtDateTime(simTime)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('simc.elapsed')}</dt>
              <dd className="font-mono">{fmtDuration(elapsedS * 1000)}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('simc.seed')}</dt>
              <dd className="font-mono">{seed}</dd>
            </div>
            <div>
              <dt className="text-muted">{t('common.status')}</dt>
              <dd className={running ? 'text-[#6ee79a]' : 'text-warn'}>{running ? t('sim.running') : t('sim.paused')}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-3 text-[12px] text-dim">{t('simc.resetHint')}</p>
      </Panel>

      <section aria-label={t('simc.scenarios')}>
        <h2 className="mb-3 font-display text-[17px] font-semibold">{t('simc.scenarios')}</h2>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {SCENARIO_ORDER.map((id) => (
            <ScenarioCard key={id} id={id} active={id === scenarioId} onRun={() => runScenario(id)} />
          ))}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={t('simc.live')} actions={<KindBadge kind="synthetic" />}>
          <div className="flex flex-col gap-3 text-[13px]">
            <div>
              <div className="mb-1 flex justify-between text-[12px] text-muted">
                <span>{t('simc.scriptProgress', { cycle: cycle + 1 })}</span>
                <span className="font-mono">
                  {Math.floor(tIn)} / {sc.cycleS}s
                </span>
              </div>
              <Meter value={tIn / sc.cycleS} color="#FF6A00" width="w-full" label={t('simc.scriptProgress', { cycle: cycle + 1 })} />
              <p className="mt-1 text-[12px] text-muted">
                {nextStep ? t('simc.nextStep', { at: nextStep.at, kind: t(`simc.step.${nextStep.kind}`) }) : t('simc.scriptDone')}
              </p>
            </div>
            <div className="border-t border-line pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-[12.5px] text-muted">
                <CloudRain size={14} /> {t('simc.weather')}
              </p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px]">
                <dt className="text-muted">{t('env.wind')}</dt>
                <dd className="font-mono">{env.windMps.toFixed(1)} m/s</dd>
                <dt className="text-muted">{t('env.rain')}</dt>
                <dd className="font-mono">{env.rainMmh.toFixed(1)} mm/h</dd>
                <dt className="text-muted">{t('env.visibility')}</dt>
                <dd className="font-mono">{env.visibilityKm.toFixed(1)} km</dd>
                <dt className="text-muted">{t('env.temperature')}</dt>
                <dd className="font-mono">{env.temperatureC.toFixed(1)} °C</dd>
                <dt className="text-muted">{t('env.weatherIndex')}</dt>
                <dd>
                  <Meter value={env.weatherIndex} color={env.weatherIndex > 0.6 ? '#F59E0B' : '#00a888'} width="w-16" label={t('env.weatherIndex')} />
                </dd>
              </dl>
            </div>
            <div className="border-t border-line pt-3">
              <p className="mb-2 text-[12.5px] text-muted">{t('simc.deviceFaults')}</p>
              {!degraded.length ? (
                <p className="text-[12.5px] text-[#6ee79a]">{t('simc.allNominal')}</p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {degraded.map((d) => (
                    <li key={d.id} className="flex items-center gap-2 text-[12.5px]">
                      <span className="w-16 font-mono">{d.id}</span>
                      <Meter value={d.health} width="w-16" label={d.id} />
                      <Button size="sm" variant="ghost" className="ms-auto" onClick={() => a.restoreDevice(d.id)}>
                        {t('dev.restore')}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </Panel>

        <Panel title={t('simc.generate')} actions={<KindBadge kind="synthetic" />}>
          <div className="flex flex-col gap-3">
            <Field label={t('common.source')}>
              <Segmented
                label={t('common.source')}
                value={genSource}
                onChange={(s) => {
                  setGenSource(s)
                  const allowed = allowedCategories(s)
                  if (!allowed.includes(genCat)) setGenCat(allowed[0])
                }}
                options={SOURCES.map((s) => ({ value: s, label: t(`src.${s}`) }))}
              />
            </Field>
            {genSource === 'credential' ? (
              <Field label={t('simc.credKind')} hint={t('simc.credKindHint')}>
                <select className="field" value={credKind} onChange={(e) => setCredKind(e.target.value as CredentialKind)}>
                  {CRED_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`credKind.${k}`)}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label={t('simc.truthCategory')} hint={t('simc.truthHint')}>
                <select className="field" value={genCat} onChange={(e) => setGenCat(e.target.value as Category)}>
                  {cats.map((c) => (
                    <option key={c} value={c}>
                      {t(`cat.${c}`)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t('simc.count')}>
              <input className="field w-24" type="number" min={1} max={20} value={genCount} onChange={(e) => setGenCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </Field>
            <Button
              variant="primary"
              icon={<Sparkles size={15} />}
              onClick={() => {
                const n = a.generateManual(genSource, genCat, genCount, genSource === 'credential' ? credKind : undefined)
                setGenMsg(n ? t('simc.generated', { n }) : genSource === 'radar' && !radar.enabled ? t('simc.radarOff') : t('simc.generatedNone'))
              }}
            >
              {t('simc.generateBtn')}
            </Button>
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <span className="text-[12.5px] text-muted">{t('simc.burst')}</span>
              {[10, 25, 50].map((n) => (
                <Button
                  key={n}
                  size="sm"
                  icon={n === 50 ? <Zap size={13} /> : <Shuffle size={13} />}
                  onClick={() => {
                    const made = a.generateBurst(n)
                    setGenMsg(t('simc.generated', { n: made }))
                  }}
                >
                  {n}
                </Button>
              ))}
            </div>
            <p className="text-[11.5px] text-dim">{t('simc.burstHint')}</p>
            <p role="status" aria-live="polite" className="min-h-[18px] text-[12.5px] text-[#6ee79a]">
              {genMsg}
            </p>
          </div>
        </Panel>

        <Panel title={t('simc.data')}>
          <div className="flex flex-col gap-3 text-[13px]">
            <dl className="grid grid-cols-2 gap-y-1 text-[12.5px]">
              <dt className="text-muted">{t('simc.storedEvents')}</dt>
              <dd className="font-mono">{nEvents}</dd>
              <dt className="text-muted">{t('nav.incidents')}</dt>
              <dd className="font-mono">{nInc}</dd>
              <dt className="text-muted">{t('id.verifications')}</dt>
              <dd className="font-mono">{nVer}</dd>
              <dt className="text-muted">{t('simc.groups')}</dt>
              <dd className="font-mono">{nClusters}</dd>
            </dl>
            <p className="flex items-start gap-2 text-[12px] text-muted">
              <Database size={14} className="mt-0.5 shrink-0" />
              {backendOnline ? t('simc.persistBackend') : t('simc.persistLocal')}
            </p>
            {!confirmReset ? (
              <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => (setConfirmReset(true), setResetMsg(null))}>
                {t('simc.resetHistory')}
              </Button>
            ) : (
              <div className="rounded-[4px] border border-crit/40 bg-crit/5 p-3">
                <p className="mb-2 text-[12.5px]">{t('simc.confirmReset')}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={async () => {
                      a.resetHistory()
                      setConfirmReset(false)
                      let msg = t('simc.historyCleared')
                      if (backendOnline) {
                        try {
                          await api.resetHistory()
                          msg = t('simc.historyClearedBoth')
                        } catch {
                          msg = t('simc.historyClearedLocalOnly')
                        }
                      }
                      setResetMsg(msg)
                    }}
                  >
                    {t('simc.confirm')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                    {t('simc.cancel')}
                  </Button>
                </div>
              </div>
            )}
            <p role="status" aria-live="polite" className="min-h-[18px] text-[12.5px] text-[#6ee79a]">
              {resetMsg}
            </p>
          </div>
        </Panel>
      </div>

      <Panel
        title={t('simc.activity')}
        actions={
          <select className="field h-7 text-[12.5px]" value={logFilter} onChange={(e) => setLogFilter(e.target.value as typeof logFilter)} aria-label={t('simc.activity')}>
            <option value="all">{t('common.all')}</option>
            {(Object.keys(KIND_COLOR) as ActivityEntry['kind'][]).map((k) => (
              <option key={k} value={k}>
                {t(`actkind.${k}`)}
              </option>
            ))}
          </select>
        }
        bodyClassName="max-h-[380px] overflow-auto px-4 py-2"
      >
        {!log.length ? (
          <Empty title={t('simc.noActivity')} />
        ) : (
          <ol className="flex flex-col">
            {log.map((x) => (
              <li key={x.id} className="grid grid-cols-[86px_96px_1fr] items-baseline gap-3 border-b border-line/60 py-1.5 text-[12.5px] last:border-0">
                <span className="font-mono text-muted">{fmtTime(x.ts)}</span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <Dot color={KIND_COLOR[x.kind]} size={6} />
                  {t(`actkind.${x.kind}`)}
                </span>
                <span>{activityText(x, tx)}</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  )
}
