import { CheckCircle2, Cpu, Database, FlaskConical, RefreshCw, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AXIS, ConfusionMatrix, GRID, ProbabilityBars, TOOLTIP } from '../components/charts'
import { Button, CategoryTag, cx, Empty, Field, KindBadge, Panel, Segmented, SourceTag, Stat } from '../components/ui'
import { BROWSER_MODEL, classifyInBrowser } from '../ai/browserModel'
import { useT, useTx } from '../i18n'
import { fmtPct, fmtTime } from '../lib/format'
import { systemMonitors, windowStats } from '../lib/summary'
import { api, type ModelCard } from '../services/api'
import { NUMERIC_FEATURES, PROFILE_SPEC } from '../sim/profiles'
import { usesBackendInference } from '../sim/engine'
import { useSim } from '../store/useSim'
import { CATEGORIES, SOURCES, type Category, type Source, type Telemetry } from '../types'

function ModelReportView({ title, algorithm, report, badge }: { title: string; algorithm: string; report: ModelCard['models']['random_forest']['test']; badge: React.ReactNode }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-display text-[15px] font-semibold">{title}</span>
        {badge}
      </div>
      <p className="font-mono text-[11.5px] text-muted">{algorithm}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[4px] border border-line bg-bg/50 px-3 py-2">
          <div className="text-[12px] text-muted">{t('ai.testAccuracy')}</div>
          <div className="font-display text-[24px] font-semibold">{fmtPct(report.accuracy)}</div>
        </div>
        <div className="rounded-[4px] border border-line bg-bg/50 px-3 py-2">
          <div className="text-[12px] text-muted">{t('ai.macroF1')}</div>
          <div className="font-display text-[24px] font-semibold">{report.macro_f1.toFixed(3)}</div>
        </div>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>{t('ai.class')}</th>
            <th>{t('ai.precision')}</th>
            <th>{t('ai.recall')}</th>
            <th>F1</th>
            <th>{t('ai.support')}</th>
          </tr>
        </thead>
        <tbody>
          {CATEGORIES.map((c) => {
            const r = report.per_class[c]
            return (
              <tr key={c}>
                <td>
                  <CategoryTag category={c} />
                </td>
                <td className="font-mono">{r.precision.toFixed(3)}</td>
                <td className="font-mono">{r.recall.toFixed(3)}</td>
                <td className="font-mono">{r.f1.toFixed(3)}</td>
                <td className="font-mono">{r.support}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <ConfusionMatrix labels={report.confusion_matrix.labels as Category[]} matrix={report.confusion_matrix.matrix} caption={t('ai.testCm')} />
    </div>
  )
}

const DEFAULT_PLAY: Telemetry = {
  signal_strength: 0.45,
  noise_level: 0.3,
  duration_s: 40,
  speed_mps: 4,
  size_m: 1.6,
  track_continuity: 0.55,
  sensor_health: 0.93,
  dropout_rate: 0.06,
  weather_index: 0.3,
  perimeter_proximity: 0.75,
}

export function AIPage() {
  const t = useT()
  const tx = useTx()
  const state = useSim()
  const { events, stats, settings, backend, setInference, setBackendAlgorithm } = state
  const [card, setCard] = useState<ModelCard | null>(null)
  const [cardErr, setCardErr] = useState<string | null>(null)
  const [retraining, setRetraining] = useState(false)
  const [seed, setSeed] = useState(20261217)
  const [samples, setSamples] = useState(1500)
  const [play, setPlay] = useState<Telemetry>(DEFAULT_PLAY)
  const [playSource, setPlaySource] = useState<Source>('radar')
  const [playFail, setPlayFail] = useState(false)
  const [backendPlay, setBackendPlay] = useState<{ category: string; confidence: number; anomaly: boolean } | null>(null)

  useEffect(() => {
    if (backend.status !== 'online') return
    let live = true
    api
      .modelCard()
      .then((c) => live && (setCard(c), setCardErr(null)))
      .catch((e) => live && setCardErr(String(e)))
    return () => {
      live = false
    }
  }, [backend.status])

  const usingBackend = usesBackendInference(state)
  const analyzed = Object.values(stats.byPredicted).reduce((a, b) => a + b, 0)
  const agree = stats.confusion.reduce((a, row, i) => a + row[i], 0)
  const w2 = windowStats(state, 120_000)
  const monitors = systemMonitors(state)
  const histData = stats.confidenceHist.map((n, i) => ({ bin: `${i * 10}–${i * 10 + 10}%`, n }))
  const recentAnalyzed = useMemo(() => events.filter((e) => e.analysis).slice(0, 120), [events])
  const playResult = useMemo(() => classifyInBrowser(playSource, play, playFail, 0), [play, playSource, playFail])
  const fixedFields: (keyof Telemetry)[] = playSource === 'ground' || playSource === 'credential' ? ['speed_mps', 'size_m'] : []

  return (
    <div className="flex flex-col gap-4">
      <div className="panel flex flex-wrap items-center gap-3 px-4 py-3 text-[12.5px]">
        <span className="font-display text-[14px] font-semibold">{t('ai.legend')}</span>
        <span className="flex items-center gap-1.5">
          <KindBadge kind="ml" /> {t('ai.legendMl')}
        </span>
        <span className="flex items-center gap-1.5">
          <KindBadge kind="rule" /> {t('ai.legendRule')}
        </span>
        <span className="flex items-center gap-1.5">
          <KindBadge kind="synthetic" /> {t('ai.legendSynthetic')}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t('ai.engine')} value={usingBackend ? 'scikit-learn' : t('ai.browserShort')} detail={usingBackend ? t(`alg.${settings.backendAlgorithm}`) : t('alg.logistic_regression')} accent="#00D9FF" icon={<Cpu size={14} />} />
        <Stat label={t('ai.analyzed')} value={analyzed.toLocaleString('en-US')} detail={t('ai.inWindow', { n: w2.analyzed })} accent="#0AA6C8" />
        <Stat label={t('ai.liveAgreement')} value={fmtPct(analyzed ? agree / analyzed : null)} detail={t('ai.vsTruth')} accent="#22C55E" />
        <Stat label={t('ai.anomalies')} value={stats.anomalies} detail={t('ai.anomalyWindow', { n: w2.anomalies })} accent="#FF6A00" />
        <Stat label={t('ai.meanConf')} value={fmtPct(w2.meanConf)} detail={t('ai.last2min')} accent="#9887ef" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.6fr)]">
        <Panel title={t('ai.status')} actions={<KindBadge kind="ml" />}>
          <div className="flex flex-col gap-4 text-[13px]">
            <Field label={t('ai.mode')} hint={t('ai.modeHint')}>
              <Segmented
                label={t('ai.mode')}
                value={settings.inference}
                onChange={setInference}
                options={[
                  { value: 'auto', label: t('ai.modeAuto') },
                  { value: 'browser', label: t('ai.modeBrowser') },
                  { value: 'backend', label: t('ai.modeBackend') },
                ]}
              />
            </Field>
            <Field label={t('ai.backendAlg')}>
              <select className="field" value={settings.backendAlgorithm} onChange={(e) => setBackendAlgorithm(e.target.value as never)} disabled={backend.status !== 'online'}>
                <option value="random_forest">{t('alg.random_forest')}</option>
                <option value="logistic_regression">{t('alg.logistic_regression')}</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-y-1.5">
              <span className="text-muted">{t('ai.backend')}</span>
              <span className={backend.status === 'online' ? 'text-[#6ee79a]' : 'text-warn'}>{t(`backend.${backend.status}`)}</span>
              <span className="text-muted">{t('ai.activeEngine')}</span>
              <span>{usingBackend ? `backend · ${settings.backendAlgorithm}` : 'browser · logistic_regression'}</span>
              <span className="text-muted">{t('ai.anomalyModel')}</span>
              <span>{usingBackend ? 'IsolationForest' : t('ai.gaussian')}</span>
              <span className="text-muted">{t('ai.trained')}</span>
              <span className="font-mono text-[12px]">{(usingBackend ? backend.modelVersion : BROWSER_MODEL.trained_at) ?? '—'}</span>
            </div>
            {backend.status !== 'online' && <p className="rounded-[4px] border border-warn/30 bg-warn/5 p-2 text-[12px] text-muted">{t('ai.offlineNote')}</p>}
          </div>
        </Panel>

        <Panel title={t('ai.monitors')} actions={<KindBadge kind="rule" />}>
          <ul className="grid gap-2 md:grid-cols-2">
            {monitors.map((m) => (
              <li key={m.id} className="flex items-start gap-2 rounded-[4px] border border-line bg-bg/40 p-2.5 text-[13px]">
                {m.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-warn" />}
                <span>
                  <span className="block font-medium">{t(`monName.${m.id}` as never)}</span>
                  <span className="text-muted">{tx(m.key, m.params)}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={t('ai.liveCm')} actions={<KindBadge kind="synthetic" />}>
          {!analyzed ? (
            <Empty title={t('ai.noAnalyses')} hint={t('ai.noAnalysesHint')} />
          ) : (
            <ConfusionMatrix labels={CATEGORIES} matrix={stats.confusion} caption={t('ai.liveCmCaption', { n: analyzed })} />
          )}
        </Panel>
        <Panel title={t('ai.confHist')}>
          {!analyzed ? (
            <Empty title={t('ai.noAnalyses')} />
          ) : (
            <div className="h-[250px]">
              <ResponsiveContainer>
                <BarChart data={histData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="bin" {...AXIS} interval={1} />
                  <YAxis {...AXIS} allowDecimals={false} />
                  <Tooltip {...TOOLTIP} formatter={(v) => [v, t('ai.events')]} />
                  <Bar dataKey="n" fill="#0AA6C8" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={t('ai.browserCard')} actions={<KindBadge kind="ml" engine="browser:logistic_regression" />}>
          <ModelReportView title={t('ai.browserTitle')} algorithm={BROWSER_MODEL.description} report={BROWSER_MODEL.metrics} badge={<span className="font-mono text-[11px] text-dim">{BROWSER_MODEL.trained_at}</span>} />
          <p className="mt-3 text-[12px] text-muted">
            {t('ai.gaussianMetrics', {
              auroc: BROWSER_MODEL.anomaly.metrics.auroc_normal_vs_other.toFixed(3),
              fpr: fmtPct(BROWSER_MODEL.anomaly.metrics.flag_rate_on_normal),
              tpr: fmtPct(BROWSER_MODEL.anomaly.metrics.flag_rate_on_non_normal),
            })}
          </p>
        </Panel>
        <Panel title={t('ai.backendCard')} actions={<KindBadge kind="ml" engine={`backend:${settings.backendAlgorithm}` as never} />}>
          {backend.status !== 'online' ? (
            <Empty title={t('ai.backendOffline')} hint={t('ai.backendOfflineHint')} />
          ) : !card ? (
            <Empty title={cardErr ? t('ai.cardError') : t('common.loading')} hint={cardErr ?? undefined} />
          ) : (
            <>
              <ModelReportView
                title={t(`alg.${settings.backendAlgorithm}`)}
                algorithm={card.models[settings.backendAlgorithm].algorithm}
                report={card.models[settings.backendAlgorithm].test}
                badge={<span className="font-mono text-[11px] text-dim">{card.trained_at}</span>}
              />
              <p className="mt-3 text-[12px] text-muted">
                {t('ai.iforestMetrics', {
                  auroc: Number(card.models.isolation_forest.test.auroc_normal_vs_other).toFixed(3),
                  fpr: fmtPct(card.models.isolation_forest.test.flag_rate_on_normal),
                  tpr: fmtPct(card.models.isolation_forest.test.flag_rate_on_non_normal),
                })}
              </p>
              <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                <Field label={t('ai.seed')}>
                  <input className="field w-32" type="number" value={seed} onChange={(e) => setSeed(Number(e.target.value))} />
                </Field>
                <Field label={t('ai.samplesPerSource')}>
                  <input className="field w-28" type="number" min={200} max={20000} value={samples} onChange={(e) => setSamples(Number(e.target.value))} />
                </Field>
                <Button
                  icon={<RefreshCw size={14} className={retraining ? 'animate-spin' : ''} />}
                  disabled={retraining}
                  onClick={async () => {
                    setRetraining(true)
                    try {
                      setCard(await api.retrain(seed, samples))
                      setCardErr(null)
                    } catch (e) {
                      setCardErr(String(e))
                    } finally {
                      setRetraining(false)
                    }
                  }}
                >
                  {retraining ? t('ai.retraining') : t('ai.retrain')}
                </Button>
              </div>
            </>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title={t('ai.playground')} actions={<KindBadge kind="ml" engine="browser:logistic_regression" />}>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Segmented label={t('common.source')} value={playSource} onChange={setPlaySource} options={SOURCES.map((s) => ({ value: s, label: t(`src.${s}`) }))} />
            {playSource === 'credential' && (
              <label className="flex items-center gap-2 text-[12.5px]">
                <input type="checkbox" checked={playFail} onChange={(e) => setPlayFail(e.target.checked)} className="accent-[#FF6A00]" />
                {t('ai.credFailed')}
              </label>
            )}
            <Button size="sm" variant="ghost" onClick={() => (setPlay(DEFAULT_PLAY), setPlayFail(false))}>
              {t('common.reset')}
            </Button>
          </div>
          <div className="grid gap-x-5 gap-y-2 md:grid-cols-2">
            {NUMERIC_FEATURES.map((f) => {
              const [lo, hi] = PROFILE_SPEC.bounds[f]
              const disabled = fixedFields.includes(f)
              return (
                <label key={f} className={cx('grid grid-cols-[1fr_auto] items-center gap-x-2 text-[12px]', disabled && 'opacity-40')}>
                  <span className="text-muted">{t(`feat.${f}`)}</span>
                  <span className="font-mono">{(disabled ? 0 : play[f]).toFixed(hi > 1 ? 1 : 2)}</span>
                  <input
                    type="range"
                    min={lo}
                    max={hi > 1 ? Math.min(hi, f === 'duration_s' ? 200 : hi) : hi}
                    step={hi > 1 ? 0.5 : 0.01}
                    value={disabled ? 0 : play[f]}
                    disabled={disabled}
                    onChange={(e) => setPlay({ ...play, [f]: Number(e.target.value) })}
                    className="col-span-2 accent-[#00D9FF]"
                    aria-label={t(`feat.${f}`)}
                  />
                </label>
              )
            })}
          </div>
        </Panel>
        <Panel title={t('ai.prediction')}>
          <div className="mb-3 flex items-center gap-3">
            <CategoryTag category={playResult.category} />
            <span className="font-mono text-[13px]">{fmtPct(playResult.confidence)}</span>
            <span className={cx('ms-auto text-[12px]', playResult.isAnomaly ? 'text-orange' : 'text-muted')}>
              {t('ai.anomalyScore')} {playResult.anomalyScore.toFixed(2)} {playResult.isAnomaly ? `· ${t('ai.flagged')}` : ''}
            </span>
          </div>
          <ProbabilityBars probs={playResult.probabilities} />
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <Button
              size="sm"
              icon={<FlaskConical size={14} />}
              disabled={backend.status !== 'online'}
              onClick={async () => {
                try {
                  const zeroed = { ...play, ...Object.fromEntries(fixedFields.map((f) => [f, 0])) }
                  const r = await api.classify([{ id: 'PLAY', source: playSource, features: zeroed, credential_failed: playFail }], settings.backendAlgorithm)
                  const x = r.results[0]
                  setBackendPlay({ category: x.category, confidence: x.confidence, anomaly: x.is_anomaly })
                } catch {
                  setBackendPlay(null)
                }
              }}
            >
              {t('ai.classifyBackend')}
            </Button>
            {backendPlay && (
              <span className="flex items-center gap-2 text-[12.5px]">
                <CategoryTag category={backendPlay.category as Category} /> <span className="font-mono">{fmtPct(backendPlay.confidence)}</span>
                {backendPlay.anomaly && <span className="text-orange">· {t('ai.flagged')}</span>}
              </span>
            )}
          </div>
          <p className="mt-3 text-[11.5px] text-dim">{t('ai.playNote')}</p>
        </Panel>
      </div>

      <Panel title={t('ai.history')} actions={<KindBadge kind="ml" />} bodyClassName="max-h-[420px] overflow-auto">
        {!recentAnalyzed.length ? (
          <Empty title={t('ai.noAnalyses')} hint={t('ai.noAnalysesHint')} />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('common.id')}</th>
                <th>{t('common.time')}</th>
                <th>{t('common.source')}</th>
                <th>{t('ai.predicted')}</th>
                <th>{t('ai.confidence')}</th>
                <th>{t('ai.anomalyScore')}</th>
                <th>{t('ai.engineCol')}</th>
                <th>{t('ai.truth')}</th>
              </tr>
            </thead>
            <tbody>
              {recentAnalyzed.map((e) => {
                const a = e.analysis!
                const match = a.category === e.truth
                return (
                  <tr key={e.id}>
                    <td className="font-mono">{e.id}</td>
                    <td className="font-mono">{fmtTime(e.ts)}</td>
                    <td>
                      <SourceTag source={e.source} />
                    </td>
                    <td>
                      <CategoryTag category={a.category} />
                    </td>
                    <td className="font-mono">{fmtPct(a.confidence)}</td>
                    <td className={cx('font-mono', a.isAnomaly && 'text-orange')}>
                      {a.anomalyScore.toFixed(2)}
                      {a.isAnomaly ? ' ▲' : ''}
                    </td>
                    <td>
                      <KindBadge kind="ml" engine={a.engine} />
                    </td>
                    <td>
                      <span className="inline-flex items-center gap-1.5">
                        {match ? <CheckCircle2 size={13} className="text-ok" aria-label={t('ai.match')} /> : <XCircle size={13} className="text-crit" aria-label={t('ai.mismatch')} />}
                        <CategoryTag category={e.truth} muted />
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title={t('ai.dataset')} actions={<KindBadge kind="synthetic" />}>
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-[13px]">
          <span className="flex items-center gap-2">
            <Database size={14} className="text-cyan" />
            <span className="font-mono">{BROWSER_MODEL.dataset.file}</span>
          </span>
          <span>
            {t('ai.rows')}: <span className="font-mono">{BROWSER_MODEL.dataset.total_samples}</span>
          </span>
          <span>
            {t('ai.split')}: <span className="font-mono">{BROWSER_MODEL.dataset.train_samples} / {BROWSER_MODEL.dataset.test_samples}</span>
          </span>
          <span>
            {t('ai.labelNoise')}: <span className="font-mono">{BROWSER_MODEL.dataset.label_noise_rows}</span>
          </span>
          <span>
            {t('ai.seed')}: <span className="font-mono">{BROWSER_MODEL.dataset.seed}</span>
          </span>
          <span className="font-mono text-[11.5px] text-dim">sha256 {BROWSER_MODEL.dataset.csv_sha256.slice(0, 16)}…</span>
        </div>
        <p className="mt-2 text-[12px] text-muted">{t('ai.datasetNote')}</p>
      </Panel>
    </div>
  )
}
