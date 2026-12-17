import { CheckCheck, Eye, FileSearch, Lock, MessageSquarePlus, UserCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, CategoryTag, cx, Drawer, Empty, Field, KindBadge, Panel, Segmented, SeverityBadge, SourceTag, Stat } from '../components/ui'
import { useT, useTx } from '../i18n'
import { fmtDateTime, fmtDuration, fmtPct, fmtTime } from '../lib/format'
import { canApply, SEVERITY_RANK } from '../sim/incidents'
import { useSim } from '../store/useSim'
import { CATEGORIES, SEVERITIES, type Category, type Incident, type IncidentStatus, type ResolutionCode, type Severity } from '../types'

const STATUS_STYLE: Record<IncidentStatus, string> = {
  new: 'text-orange border-orange/50 bg-orange/10',
  acknowledged: 'text-[#7dd3fc] border-[#7dd3fc]/40 bg-[#7dd3fc]/8',
  investigated: 'text-[#c4b5fd] border-[#c4b5fd]/40 bg-[#c4b5fd]/8',
  closed: 'text-muted border-line-strong bg-panel-2',
}

export function StatusTag({ status }: { status: IncidentStatus }) {
  const t = useT()
  return <span className={cx('inline-flex whitespace-nowrap rounded-[3px] border px-1.5 py-[1px] text-[12px]', STATUS_STYLE[status])}>{t(`istatus.${status}`)}</span>
}

const RESOLUTIONS: ResolutionCode[] = ['false_alarm', 'environmental', 'maintenance', 'authorized_activity', 'credential_handled', 'other']

type StatusFilter = 'active' | IncidentStatus | 'all'

export function IncidentsPage() {
  const t = useT()
  const incidents = useSim((s) => s.incidents)
  const istats = useSim((s) => s.stats.incidents)
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<StatusFilter>('active')
  const [minSev, setMinSev] = useState<Severity>('info')
  const [cat, setCat] = useState<Category | 'all'>('all')
  const [q, setQ] = useState('')
  const openId = params.get('id')
  const open = incidents.find((i) => i.id === openId) ?? null

  const rows = useMemo(
    () =>
      incidents.filter((i) => {
        if (status === 'active' ? i.status === 'closed' : status !== 'all' && i.status !== status) return false
        if (SEVERITY_RANK[i.severity] < SEVERITY_RANK[minSev]) return false
        if (cat !== 'all' && i.category !== cat) return false
        if (q && !`${i.id} ${i.sensorId} ${i.sector}`.toLowerCase().includes(q.toLowerCase())) return false
        return true
      }),
    [incidents, status, minSev, cat, q],
  )
  const counts = useMemo(() => {
    const c = { new: 0, acknowledged: 0, investigated: 0, closed: 0 }
    for (const i of incidents) c[i.status]++
    return c
  }, [incidents])
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('id', id)
    else next.delete('id')
    setParams(next, { replace: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="panel flex flex-wrap items-center gap-3 border-s-2 border-s-orange px-4 py-3 text-[13px]">
        <UserCheck size={18} className="shrink-0 text-orange" />
        <p className="min-w-0 flex-1">
          <span className="font-display text-[14.5px] font-semibold">{t('inc.humanTitle')}</span> <span className="text-muted">{t('inc.human')}</span>
        </p>
        <KindBadge kind="rule" />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label={t('istatus.new')} value={counts.new} detail={t('inc.awaitingAck')} accent="#FF6A00" />
        <Stat label={t('istatus.acknowledged')} value={counts.acknowledged} accent="#7dd3fc" />
        <Stat label={t('istatus.investigated')} value={counts.investigated} accent="#c4b5fd" />
        <Stat label={t('istatus.closed')} value={counts.closed} detail={t('inc.createdTotal', { n: istats.created })} accent="#22C55E" />
        <Stat label={t('inc.mtta')} value={istats.ackCount ? fmtDuration(istats.ackTimeSum / istats.ackCount) : '—'} detail={t('inc.mttaHint')} accent="#0AA6C8" />
        <Stat label={t('inc.mttr')} value={istats.resolveCount ? fmtDuration(istats.resolveTimeSum / istats.resolveCount) : '—'} detail={t('inc.mttrHint')} accent="#9887ef" />
      </div>

      <Panel
        title={t('inc.queue')}
        actions={<span className="text-[12px] text-muted">{t('inc.showing', { n: rows.length, total: incidents.length })}</span>}
        bodyClassName="p-0"
      >
        <div className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">
          <Segmented
            label={t('common.status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'active', label: t('inc.active') },
              { value: 'new', label: t('istatus.new') },
              { value: 'acknowledged', label: t('istatus.acknowledged') },
              { value: 'investigated', label: t('istatus.investigated') },
              { value: 'closed', label: t('istatus.closed') },
              { value: 'all', label: t('common.all') },
            ]}
          />
          <Field label={t('inc.minSeverity')}>
            <select className="field" value={minSev} onChange={(e) => setMinSev(e.target.value as Severity)}>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {t(`sev.${s}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('sim.category')}>
            <select className="field" value={cat} onChange={(e) => setCat(e.target.value as Category | 'all')}>
              <option value="all">{t('common.all')}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`cat.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('inc.search')}>
            <input className="field w-48" value={q} onChange={(e) => setQ(e.target.value)} placeholder="INC-0001, CAM-01…" />
          </Field>
        </div>
        <div className="max-h-[620px] overflow-auto">
          {!rows.length ? (
            <Empty title={incidents.length ? t('inc.noMatch') : t('inc.none')} hint={incidents.length ? t('inc.noMatchHint') : t('inc.noneHint')} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.id')}</th>
                  <th>{t('inc.opened')}</th>
                  <th>{t('common.severity')}</th>
                  <th>{t('sim.category')}</th>
                  <th>{t('common.source')}</th>
                  <th>{t('fusion.sensor')}</th>
                  <th>{t('gs.sector')}</th>
                  <th>{t('inc.evidence')}</th>
                  <th>{t('common.status')}</th>
                  <th>
                    <span className="sr-only">{t('inc.open')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} className={cx('cursor-pointer', i.status === 'new' && 'bg-orange/[0.035]')} onClick={() => setOpen(i.id)}>
                    <td className="font-mono">
                      {i.id}
                      {i.newEvidence && <span className="ms-1.5 inline-block h-1.5 w-1.5 rounded-full bg-cyan align-middle" title={t('inc.newEvidence')} />}
                    </td>
                    <td className="font-mono">{fmtTime(i.createdAt)}</td>
                    <td>
                      <SeverityBadge severity={i.severity} />
                    </td>
                    <td>
                      <CategoryTag category={i.category} />
                    </td>
                    <td>{i.source === 'fusion' ? t('inc.fusionSource') : <SourceTag source={i.source} />}</td>
                    <td className="font-mono">{i.sensorId}</td>
                    <td>{t(`sector.${i.sector}`)}</td>
                    <td className="font-mono">{i.eventIds.length}</td>
                    <td>
                      <StatusTag status={i.status} />
                    </td>
                    <td>
                      <Button size="sm" variant="ghost" onClick={(e) => (e.stopPropagation(), setOpen(i.id))}>
                        {t('inc.open')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Panel>

      <Drawer
        open={!!open}
        onClose={() => setOpen(null)}
        title={
          open && (
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{open.id}</span>
              <SeverityBadge severity={open.severity} />
              <StatusTag status={open.status} />
            </span>
          )
        }
      >
        {open && <IncidentDetail inc={open} />}
      </Drawer>
    </div>
  )
}

function IncidentDetail({ inc }: { inc: Incident }) {
  const t = useT()
  const tx = useTx()
  const act = useSim((s) => s.incidentAction)
  const events = useSim((s) => s.events)
  const operator = useSim((s) => s.settings.operator)
  const [note, setNote] = useState('')
  const [resolution, setResolution] = useState<ResolutionCode>('false_alarm')
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const evidence = useMemo(() => {
    const ids = new Set(inc.eventIds)
    return events.filter((e) => ids.has(e.id))
  }, [events, inc.eventIds])
  const run = (a: Parameters<typeof act>[1], okKey: string) => {
    const e = act(inc.id, a)
    setErr(e)
    setDone(e ? null : okKey)
    if (!e && a.type === 'note') setNote('')
  }

  return (
    <div className="flex flex-col gap-5 text-[13px]">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <dt className="text-muted">{t('sim.category')}</dt>
        <dd>
          <CategoryTag category={inc.category} />
        </dd>
        <dt className="text-muted">{t('common.source')}</dt>
        <dd>{inc.source === 'fusion' ? t('inc.fusionSource') : <SourceTag source={inc.source} />}</dd>
        <dt className="text-muted">{t('fusion.sensor')}</dt>
        <dd className="font-mono">{inc.sensorId}</dd>
        <dt className="text-muted">{t('gs.sector')}</dt>
        <dd>{t(`sector.${inc.sector}`)}</dd>
        <dt className="text-muted">{t('inc.opened')}</dt>
        <dd className="font-mono">{fmtDateTime(inc.createdAt)}</dd>
        <dt className="text-muted">{t('inc.updated')}</dt>
        <dd className="font-mono">{fmtDateTime(inc.updatedAt)}</dd>
        {inc.clusterId && (
          <>
            <dt className="text-muted">{t('fusion.group')}</dt>
            <dd>
              <Link to={`/fusion?id=${inc.clusterId}`} className="font-mono text-cyan hover:underline">
                {inc.clusterId}
              </Link>
            </dd>
          </>
        )}
        {inc.resolution && (
          <>
            <dt className="text-muted">{t('inc.resolution')}</dt>
            <dd>{t(`res.${inc.resolution}`)}</dd>
          </>
        )}
      </dl>

      <section className="rounded-[4px] border border-line bg-bg/40 p-3">
        <h3 className="mb-1 font-display text-[14px] font-semibold">{t('inc.decisions')}</h3>
        <p className="mb-3 text-[12px] text-muted">{t('inc.decisionsHint', { operator })}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<Eye size={14} />} onClick={() => run({ type: 'review' }, 'inc.done.review')}>
            {t('inc.review')}
          </Button>
          <Button size="sm" variant="primary" icon={<CheckCheck size={14} />} disabled={!canApply(inc, 'acknowledge')} onClick={() => run({ type: 'acknowledge' }, 'inc.done.acknowledge')}>
            {t('inc.acknowledge')}
          </Button>
          <Button size="sm" icon={<FileSearch size={14} />} disabled={!canApply(inc, 'investigate')} onClick={() => run({ type: 'investigate' }, 'inc.done.investigate')}>
            {t('inc.investigate')}
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <Field label={t('inc.resolution')}>
            <select className="field" value={resolution} onChange={(e) => setResolution(e.target.value as ResolutionCode)} disabled={!canApply(inc, 'close')}>
              {RESOLUTIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`res.${r}`)}
                </option>
              ))}
            </select>
          </Field>
          <Button size="sm" variant="success" icon={<Lock size={14} />} disabled={!canApply(inc, 'close')} onClick={() => run({ type: 'close', resolution }, 'inc.done.close')}>
            {t('inc.close')}
          </Button>
        </div>
        {inc.status === 'new' && <p className="mt-2 text-[11.5px] text-dim">{t('inc.closeNeedsAck')}</p>}
        <div className="mt-3 border-t border-line pt-3">
          <Field label={t('inc.addNote')}>
            <textarea className="field min-h-[72px] py-2" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={t('inc.notePlaceholder')} />
          </Field>
          <Button size="sm" className="mt-2" icon={<MessageSquarePlus size={14} />} onClick={() => run({ type: 'note', text: note }, 'inc.done.note')}>
            {t('inc.saveNote')}
          </Button>
        </div>
        <p role="status" aria-live="polite" className={cx('mt-2 min-h-[18px] text-[12px]', err ? 'text-[#ff8a8a]' : 'text-[#6ee79a]')}>
          {err ? tx(err) : done ? tx(done) : ''}
        </p>
      </section>

      <section>
        <h3 className="mb-2 font-display text-[14px] font-semibold">
          {t('inc.evidence')} <span className="font-mono text-[12px] font-normal text-muted">({inc.eventIds.length})</span>
        </h3>
        {inc.eventIds.length > evidence.length && <p className="mb-2 text-[12px] text-dim">{t('inc.evidenceTrimmed', { n: inc.eventIds.length - evidence.length })}</p>}
        <ul className="flex flex-col gap-1.5">
          {evidence.map((e) => (
            <li key={e.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[4px] border border-line bg-bg/40 px-3 py-2 text-[12.5px]">
              <span className="font-mono text-muted">{fmtTime(e.ts)}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <SourceTag source={e.source} />
                <span className="truncate">{t(`sub.${e.subtype}`)}</span>
                <span className="font-mono text-dim">{e.sensorId}</span>
              </span>
              <span className="flex items-center gap-2">
                {e.analysis && <CategoryTag category={e.analysis.category} />}
                <span className="font-mono text-muted">{e.analysis ? fmtPct(e.analysis.confidence, 0) : ''}</span>
              </span>
            </li>
          ))}
        </ul>
        {inc.source === 'fusion' || inc.clusterId ? <p className="mt-2 text-[11.5px] text-dim">{t('fusion.identityNote')}</p> : null}
      </section>

      {inc.notes.length > 0 && (
        <section>
          <h3 className="mb-2 font-display text-[14px] font-semibold">{t('inc.notes')}</h3>
          <ul className="flex flex-col gap-2">
            {inc.notes.map((n) => (
              <li key={n.id} className="rounded-[4px] border border-line bg-panel-2 px-3 py-2">
                <div className="mb-1 flex gap-2 text-[11.5px] text-muted">
                  <span>{n.author}</span>
                  <span className="font-mono">{fmtDateTime(n.ts)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words">{n.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="mb-2 font-display text-[14px] font-semibold">{t('inc.history')}</h3>
        <ol className="relative flex flex-col gap-2 border-s border-line ps-4">
          {inc.history.map((h, idx) => (
            <li key={idx} className="relative text-[12.5px]">
              <span className="absolute -start-[21px] top-1.5 h-2 w-2 rounded-full border border-line-strong bg-panel" aria-hidden />
              <span className="font-mono text-muted">{fmtTime(h.ts)}</span> <span className="font-medium">{t(`hist.${h.action}`)}</span>{' '}
              <span className="text-muted">· {h.actor}</span>
              {h.detail && (
                <span className="text-muted">
                  {' · '}
                  {h.action === 'close'
                    ? t(`res.${h.detail as ResolutionCode}`)
                    : h.action === 'escalate'
                      ? h.detail
                          .split('→')
                          .map((x) => tx(`sev.${x}`))
                          .join(' → ')
                      : <span className="font-mono">{h.detail}</span>}
                </span>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
