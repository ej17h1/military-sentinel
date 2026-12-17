import { ArrowRight, Fingerprint, Link2, Link2Off, ShieldQuestion } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, CategoryTag, cx, Dot, Empty, KindBadge, Meter, Panel, Segmented, SourceTag, Stat } from '../components/ui'
import { useT } from '../i18n'
import { CATEGORY_COLOR, SOURCE_COLOR } from '../lib/colors'
import { fmtPct, fmtTime } from '../lib/format'
import { FUSION_PARAMS } from '../sim/fusion'
import { gridRef } from '../sim/world'
import { useSim } from '../store/useSim'
import { CATEGORIES, SOURCES, type AssociationLevel, type EventStatus, type FusionCluster, type SectorId, type SimEvent, type TruthLink } from '../types'

const LEVEL_STYLE: Record<AssociationLevel, string> = {
  origin: 'text-ink border-line-strong',
  probable: 'text-cyan border-cyan/45',
  possible: 'text-[#9ec9d6] border-[#9ec9d6]/35',
  weak: 'text-muted border-line-strong border-dashed',
}

function LevelTag({ level }: { level: AssociationLevel }) {
  const t = useT()
  return <span className={cx('inline-flex whitespace-nowrap rounded-[3px] border px-1.5 py-[1px] text-[11.5px]', LEVEL_STYLE[level])}>{t(`level.${level}`)}</span>
}

function TruthTag({ link, credential }: { link: TruthLink; credential: boolean }) {
  const t = useT()
  if (credential)
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-muted">
        <Fingerprint size={13} /> {t('fusion.identityNotEstablished')}
      </span>
    )
  const icon = link === 'same_object' ? <Link2 size={13} className="text-ok" /> : link === 'different_object' ? <Link2Off size={13} className="text-warn" /> : <ShieldQuestion size={13} className="text-dim" />
  return (
    <span className="inline-flex items-center gap-1 text-[12px]">
      {icon} {t(`truth.${link}`)}
    </span>
  )
}

const PIPE: EventStatus[] = ['received', 'analyzing', 'classified', 'fused', 'escalated', 'logged']
const SECTOR_GRID: SectorId[] = ['NW', 'N', 'NE', 'W', 'INT', 'E', 'SW', 'S', 'SE']

export function FusionPage() {
  const t = useT()
  const events = useSim((s) => s.events)
  const clusters = useSim((s) => s.clusters)
  const fstats = useSim((s) => s.stats.fusion)
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState<'open' | 'multi' | 'all'>('open')
  const selId = params.get('id')

  const eventIndex = useMemo(() => new Map(events.map((e) => [e.id, e])), [events])
  const open = clusters.filter((c) => c.status === 'open')
  const multi = clusters.filter((c) => c.sources.length > 1)
  const shown = filter === 'open' ? open : filter === 'multi' ? multi : clusters
  const sel = clusters.find((c) => c.id === selId) ?? null
  const stream = events.slice(0, 60)
  const pipeCounts = useMemo(() => {
    const out = Object.fromEntries(PIPE.map((p) => [p, 0])) as Record<EventStatus, number>
    for (const e of events.slice(0, 300)) out[e.status]++
    return out
  }, [events])
  const sectorPicture = useMemo(() => {
    const m = new Map<SectorId, { n: number; sources: Set<string>; top: FusionCluster | null }>()
    for (const c of open) {
      const cur = m.get(c.sector) ?? { n: 0, sources: new Set<string>(), top: null }
      cur.n++
      c.sources.forEach((s) => cur.sources.add(s))
      if (!cur.top || (c.fusedCategory !== 'normal' && (cur.top.fusedCategory === 'normal' || c.members.length > cur.top.members.length))) cur.top = c
      m.set(c.sector, cur)
    }
    return m
  }, [open])
  const select = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('id', id)
    else next.delete('id')
    setParams(next, { replace: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="panel flex flex-wrap items-start gap-3 border-s-2 border-s-cyan px-4 py-3">
        <Fingerprint size={18} className="mt-0.5 shrink-0 text-cyan" />
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="font-display text-[14.5px] font-semibold">{t('fusion.policyTitle')}</p>
          <p className="max-w-[110ch] text-muted">{t('fusion.policy')}</p>
        </div>
        <KindBadge kind="rule" />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={t('fusion.openGroups')} value={open.length} detail={t('fusion.totalGroups', { n: clusters.length })} accent="#00D9FF" />
        <Stat label={t('fusion.multiSource')} value={multi.length} detail={t('fusion.multiSourceHint')} accent="#9887ef" />
        <Stat label={t('fusion.links')} value={fstats.links} detail={t('fusion.linksHint')} accent="#0AA6C8" />
        <Stat label={t('truth.same_object')} value={fstats.sameObject} detail={t('fusion.syntheticTruth')} accent="#22C55E" />
        <Stat label={t('truth.different_object')} value={fstats.differentObject} detail={t('fusion.syntheticTruth')} accent="#F59E0B" />
        <Stat label={t('truth.unverifiable')} value={fstats.unverifiable} detail={t('fusion.unverifiableHint')} accent="#5B6676" />
      </div>

      <Panel title={t('fusion.pipeline')} actions={<span className="text-[12px] text-muted">{t('fusion.pipelineHint')}</span>}>
        <ol className="flex flex-wrap items-center gap-2">
          {PIPE.map((p, i) => (
            <li key={p} className="flex items-center gap-2">
              <span className="flex min-w-[118px] flex-col rounded-[4px] border border-line bg-bg/50 px-3 py-2">
                <span className="text-[12px] text-muted">{t(`pipe.${p}`)}</span>
                <span className="font-display text-[22px] font-semibold leading-tight">{pipeCounts[p]}</span>
              </span>
              {i < PIPE.length - 2 && <ArrowRight size={15} className="text-dim rtl:rotate-180" aria-hidden />}
              {i === PIPE.length - 2 && <span className="text-[12px] text-dim">/</span>}
            </li>
          ))}
        </ol>
      </Panel>

      <div className="grid gap-4 min-[1880px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel title={t('fusion.stream')} actions={<KindBadge kind="synthetic" />} bodyClassName="max-h-[520px] overflow-auto">
          {!stream.length ? (
            <Empty title={t('fusion.noStream')} hint={t('fusion.noStreamHint')} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.id')}</th>
                  <th>{t('common.time')}</th>
                  <th>{t('common.source')}</th>
                  <th>{t('common.type')}</th>
                  <th>{t('fusion.quality')}</th>
                  <th>{t('ai.confidence')}</th>
                  <th>{t('pipe.status')}</th>
                  <th>{t('fusion.group')}</th>
                </tr>
              </thead>
              <tbody>
                {stream.map((e) => (
                  <tr key={e.id}>
                    <td className="font-mono">{e.id}</td>
                    <td className="font-mono">{fmtTime(e.ts)}</td>
                    <td>
                      <SourceTag source={e.source} />
                    </td>
                    <td className="max-w-[180px] truncate">{t(`sub.${e.subtype}`)}</td>
                    <td>
                      <Meter value={e.quality} width="w-14" label={t('fusion.quality')} />
                    </td>
                    <td className="font-mono">{e.analysis ? fmtPct(e.analysis.confidence, 0) : '—'}</td>
                    <td>
                      <span className={cx('text-[12px]', e.status === 'escalated' ? 'text-orange' : e.status === 'received' || e.status === 'analyzing' ? 'text-warn' : 'text-muted')}>{t(`pipe.${e.status}`)}</span>
                    </td>
                    <td>
                      {e.clusterId ? (
                        <button type="button" className="font-mono text-cyan hover:underline" onClick={() => select(e.clusterId!)}>
                          {e.clusterId}
                        </button>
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

        <Panel
          title={t('fusion.groups')}
          actions={
            <Segmented
              label={t('fusion.groups')}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'open', label: t('fusion.filterOpen') },
                { value: 'multi', label: t('fusion.filterMulti') },
                { value: 'all', label: t('common.all') },
              ]}
            />
          }
          bodyClassName="max-h-[520px] overflow-auto p-2"
        >
          {!shown.length ? (
            <Empty title={t('fusion.noGroups')} hint={t('fusion.noGroupsHint')} />
          ) : (
            <ul className="flex flex-col gap-1">
              {shown.slice(0, 80).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => select(c.id)}
                    className={cx(
                      'grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[4px] border px-3 py-2 text-start text-[13px] transition-colors',
                      sel?.id === c.id ? 'border-cyan/50 bg-cyan/5' : 'border-transparent hover:bg-panel-2',
                    )}
                  >
                    <span className="font-mono text-[12px] text-muted">{c.id}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                      <CategoryTag category={c.fusedCategory} />
                      <span className="flex items-center gap-1" aria-label={t('fusion.sources')}>
                        {SOURCES.map((s) => (
                          <span key={s} title={t(`src.${s}`)} className={cx('h-2 w-2 rounded-full', !c.sources.includes(s) && 'opacity-15')} style={{ background: SOURCE_COLOR[s] }} />
                        ))}
                      </span>
                      <span className="text-[12px] text-muted">
                        {t(`sector.${c.sector}`)} · {t('fusion.nObs', { n: c.members.length })}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-[12px] text-muted">
                      {c.status === 'open' && <Dot color="#22C55E" />}
                      <span className="font-mono">{fmtTime(c.updatedAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(320px,1fr)]">
        <Panel
          title={sel ? `${t('fusion.detail')} ${sel.id}` : t('fusion.detail')}
          actions={sel && <Button size="sm" variant="ghost" onClick={() => select(null)}>{t('common.close')}</Button>}
        >
          {!sel ? (
            <Empty title={t('fusion.selectGroup')} hint={t('fusion.selectGroupHint')} />
          ) : (
            <GroupDetail cluster={sel} eventIndex={eventIndex} />
          )}
        </Panel>

        <Panel title={t('fusion.sectorPicture')} actions={<KindBadge kind="rule" />}>
          <div className="grid grid-cols-3 gap-1.5" role="grid" aria-label={t('fusion.sectorPicture')}>
            {SECTOR_GRID.map((sec) => {
              const cell = sectorPicture.get(sec)
              const cat = cell?.top?.fusedCategory
              return (
                <div
                  key={sec}
                  role="gridcell"
                  className={cx('flex min-h-[86px] flex-col gap-1 rounded-[4px] border p-2 text-[12px]', cell ? 'border-line-strong bg-panel-2' : 'border-line bg-bg/40')}
                  style={cat && cat !== 'normal' ? { boxShadow: `inset 0 -3px 0 ${CATEGORY_COLOR[cat]}` } : undefined}
                >
                  <span className="font-display text-[13px] font-semibold">{t(`sector.${sec}`)}</span>
                  {cell ? (
                    <>
                      <span className="text-muted">{t('fusion.nGroups', { n: cell.n })}</span>
                      {cat && <CategoryTag category={cat} />}
                      <span className="flex gap-1">
                        {SOURCES.filter((s) => cell.sources.has(s)).map((s) => (
                          <span key={s} className="h-1.5 w-1.5 rounded-full" style={{ background: SOURCE_COLOR[s] }} title={t(`src.${s}`)} />
                        ))}
                      </span>
                    </>
                  ) : (
                    <span className="text-dim">{t('fusion.quiet')}</span>
                  )}
                </div>
              )
            })}
          </div>
          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3 text-[12px]">
            <dt className="text-muted">{t('fusion.pMaxDist')}</dt>
            <dd className="font-mono">{FUSION_PARAMS.maxDistanceM} m</dd>
            <dt className="text-muted">{t('fusion.pMaxGap')}</dt>
            <dd className="font-mono">{FUSION_PARAMS.maxGapMs / 1000} s</dd>
            <dt className="text-muted">{t('fusion.pScore')}</dt>
            <dd className="font-mono">
              e^(−d/{FUSION_PARAMS.distanceScaleM}) · e^(−Δt/{FUSION_PARAMS.timeScaleMs / 1000}s)
            </dd>
            <dt className="text-muted">{t('fusion.pMin')}</dt>
            <dd className="font-mono">{FUSION_PARAMS.minScore}</dd>
            <dt className="text-muted">{t('fusion.pClose')}</dt>
            <dd className="font-mono">{FUSION_PARAMS.closeAfterMs / 1000} s</dd>
          </dl>
        </Panel>
      </div>
    </div>
  )
}

function GroupDetail({ cluster, eventIndex }: { cluster: FusionCluster; eventIndex: Map<string, SimEvent> }) {
  const t = useT()
  const incidents = useSim((s) => s.incidents)
  const linkedIncident = incidents.find((i) => i.clusterId === cluster.id)
  const totalVotes = Object.values(cluster.votes).reduce((a, b) => a + b, 0) || 1
  const hasCredential = cluster.sources.includes('credential')
  const sameObj = cluster.members.filter((m) => m.truthLink === 'same_object').length
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
          <dt className="text-muted">{t('fusion.fusedCategory')}</dt>
          <dd>
            <CategoryTag category={cluster.fusedCategory} />
          </dd>
          <dt className="text-muted">{t('fusion.fusedConf')}</dt>
          <dd className="font-mono">{fmtPct(cluster.fusedConfidence)}</dd>
          <dt className="text-muted">{t('common.status')}</dt>
          <dd>{t(cluster.status === 'open' ? 'fusion.statusOpen' : 'fusion.statusClosed')}</dd>
          <dt className="text-muted">{t('gs.sector')}</dt>
          <dd>{t(`sector.${cluster.sector}`)}</dd>
          <dt className="text-muted">{t('fusion.centroid')}</dt>
          <dd className="font-mono text-[12px]">{gridRef(cluster.centroid)}</dd>
          <dt className="text-muted">{t('fusion.window')}</dt>
          <dd className="font-mono text-[12px]">
            {fmtTime(cluster.createdAt)} – {fmtTime(cluster.updatedAt)}
          </dd>
          {linkedIncident && (
            <>
              <dt className="text-muted">{t('nav.incidents')}</dt>
              <dd>
                <Link className="font-mono text-cyan hover:underline" to={`/incidents?id=${linkedIncident.id}`}>
                  {linkedIncident.id}
                </Link>
              </dd>
            </>
          )}
        </dl>
        <div>
          <p className="mb-2 text-[12.5px] text-muted">{t('fusion.votes')}</p>
          <div className="flex flex-col gap-1.5">
            {CATEGORIES.filter((c) => cluster.votes[c] > 0).map((c) => (
              <div key={c} className="grid grid-cols-[130px_1fr_46px] items-center gap-2 text-[12px]">
                <span className="truncate text-muted">{t(`cat.${c}`)}</span>
                <span className="relative h-2 overflow-hidden rounded-[2px] bg-panel-3">
                  <span className="absolute inset-y-0 start-0 rounded-[2px]" style={{ width: `${(cluster.votes[c] / totalVotes) * 100}%`, background: CATEGORY_COLOR[c] }} />
                </span>
                <span className="text-end font-mono">{((cluster.votes[c] / totalVotes) * 100).toFixed(0)}%</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11.5px] text-dim">{t('fusion.votesNote')}</p>
        </div>
      </div>

      <div className={cx('rounded-[4px] border p-3 text-[12.5px]', sameObj ? 'border-ok/30 bg-ok/5' : 'border-line bg-bg/40')}>
        {sameObj ? t('fusion.verifiedNote', { n: sameObj + 1 }) : t('fusion.uncertainNote')}
        {hasCredential && <span className="mt-1 block text-muted">{t('fusion.identityNote')}</span>}
      </div>

      <table className="tbl">
        <thead>
          <tr>
            <th>{t('common.id')}</th>
            <th>{t('common.source')}</th>
            <th>{t('fusion.sensor')}</th>
            <th>{t('common.time')}</th>
            <th>{t('ai.predicted')}</th>
            <th>{t('fusion.assoc')}</th>
            <th>{t('fusion.level')}</th>
            <th>{t('fusion.truth')}</th>
          </tr>
        </thead>
        <tbody>
          {cluster.members.map((m) => {
            const e = eventIndex.get(m.eventId)
            return (
              <tr key={m.eventId}>
                <td className="font-mono">{m.eventId}</td>
                <td>
                  <SourceTag source={m.source} />
                </td>
                <td className="font-mono">{m.sensorId}</td>
                <td className="font-mono">{fmtTime(m.ts)}</td>
                <td>{e?.analysis ? <CategoryTag category={e.analysis.category} /> : <span className="text-dim">{t('fusion.evicted')}</span>}</td>
                <td className="font-mono">{m.level === 'origin' ? '—' : m.association.toFixed(2)}</td>
                <td>
                  <LevelTag level={m.level} />
                </td>
                <td>{m.level === 'origin' && m.source !== 'credential' ? <span className="text-[12px] text-dim">{t('fusion.origin')}</span> : <TruthTag link={m.truthLink} credential={m.source === 'credential'} />}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
