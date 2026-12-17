import { BadgeCheck, Ban, CircleCheck, CircleX, KeyRound, Nfc, RefreshCcw, ShieldOff, TriangleAlert, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, cx, Empty, Field, KindBadge, Meter, Panel, Segmented, Stat } from '../components/ui'
import { useT } from '../i18n'
import { fmtDate, fmtTime } from '../lib/format'
import { DEPARTMENTS, effectiveStatus } from '../sim/identity'
import { useSim } from '../store/useSim'
import type { CredentialStatus, Personnel, ServiceBranch, Verification } from '../types'

const STATUS_STYLE: Record<CredentialStatus, string> = {
  active: 'text-[#6ee79a] border-ok/50 bg-ok/10',
  expired: 'text-[#fbbf5c] border-warn/50 bg-warn/10',
  revoked: 'text-[#ff8a8a] border-crit/50 bg-crit/10',
  suspended: 'text-[#c4b5fd] border-[#c4b5fd]/40 bg-[#c4b5fd]/10',
}

function CredStatus({ status }: { status: CredentialStatus }) {
  const t = useT()
  return <span className={cx('inline-flex rounded-[3px] border px-1.5 py-[1px] text-[12px] font-medium', STATUS_STYLE[status])}>{t(`cred.${status}`)}</span>
}

function BadgeCard({ p, now }: { p: Personnel; now: number }) {
  const t = useT()
  const st = effectiveStatus(p, now)
  return (
    <div className="relative mx-auto aspect-[1.586] w-full max-w-[380px] overflow-hidden rounded-[12px] border border-line-strong bg-gradient-to-br from-[#16233a] via-[#101a2a] to-[#0a1019] p-4 shadow-2xl" dir="ltr">
      <div className="absolute -end-10 -top-10 h-40 w-40 rounded-full border border-cyan/10" />
      <div className="absolute -end-4 -top-4 h-24 w-24 rounded-full border border-cyan/15" />
      <div className="flex items-start justify-between">
        <div>
          <div className="font-display text-[15px] font-bold tracking-[0.08em] text-ink">SENTINEL ID</div>
          <div className="text-[10px] text-muted">{t('id.badgeSub')}</div>
        </div>
        <Nfc size={26} className="text-cyan" aria-hidden />
      </div>
      <div className="mt-4 flex gap-3">
        <div className="grid h-[72px] w-[60px] shrink-0 place-items-center rounded-[6px] border border-line-strong bg-panel-3 font-display text-[22px] font-semibold text-muted">
          {p.name
            .split(' ')
            .map((w) => w[0])
            .join('')
            .slice(0, 2)
            .toUpperCase()}
        </div>
        <div className="min-w-0 text-[12px] leading-snug">
          <div className="truncate font-display text-[16px] font-semibold text-ink">{p.name}</div>
          <div className="text-muted">
            {t(`svc.${p.service}`)} · {p.department}
          </div>
          <div className="mt-1 font-mono text-[12px] text-ink">{p.id}</div>
          <div className="font-mono text-[11px] text-cyan">{p.credentialRef}</div>
        </div>
      </div>
      <div className="absolute inset-x-4 bottom-3 flex items-end justify-between">
        <div className="font-mono text-[10px] text-muted">
          <div>
            {t('id.expires')} {fmtDate(p.expiresAt)}
          </div>
          <div>FP {p.fingerprint.slice(0, 10)}…</div>
        </div>
        <CredStatus status={st} />
      </div>
      {st !== 'active' && <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,transparent_0_14px,rgba(239,68,68,0.06)_14px_16px)]" />}
    </div>
  )
}

function VerificationResult({ v }: { v: Verification }) {
  const t = useT()
  const ok = v.result === 'granted'
  const err = v.result === 'error'
  return (
    <div
      className={cx('alert-in mt-3 flex items-start gap-3 rounded-[5px] border p-3', ok ? 'border-ok/50 bg-ok/10' : err ? 'border-warn/50 bg-warn/10' : 'border-crit/50 bg-crit/10')}
      role="status"
    >
      {ok ? <CircleCheck className="text-ok" size={22} /> : err ? <TriangleAlert className="text-warn" size={22} /> : <CircleX className="text-crit" size={22} />}
      <div className="text-[13px]">
        <div className="font-display text-[16px] font-semibold">{t(`ver.${v.result}`)}</div>
        <div className="text-muted">{t(`reason.${v.reason}`)}</div>
        <div className="mt-1 font-mono text-[11.5px] text-muted">
          {v.id} · {v.checkpointId} · {fmtTime(v.ts)}
        </div>
      </div>
    </div>
  )
}

export function SentinelIdPage() {
  const t = useT()
  const personnel = useSim((s) => s.personnel)
  const checkpoints = useSim((s) => s.checkpoints)
  const verifications = useSim((s) => s.verifications)
  const simTime = useSim((s) => s.simTime)
  const vstats = useSim((s) => s.stats.verifications)
  const register = useSim((s) => s.registerPersonnel)
  const updateCredential = useSim((s) => s.updateCredential)
  const operatorVerify = useSim((s) => s.operatorVerify)
  const randomRef = useSim((s) => s.randomUnregisteredRef)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | CredentialStatus>('all')
  const [selectedId, setSelectedId] = useState<string>(personnel[0]?.id ?? '')
  const [cp, setCp] = useState(checkpoints[0].id)
  const [presented, setPresented] = useState<string>(personnel[0]?.credentialRef ?? '')
  const [lastResult, setLastResult] = useState<Verification | null>(null)
  const [verFilter, setVerFilter] = useState<'all' | 'granted' | 'denied' | 'error'>('all')
  const [form, setForm] = useState({ name: '', service: 'enlisted' as ServiceBranch, department: DEPARTMENTS[0], validDays: 365, zones: ['CP-GA'] as string[] })
  const [formMsg, setFormMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [revokeReason, setRevokeReason] = useState('')
  const [actionMsg, setActionMsg] = useState<string | null>(null)

  const counts = useMemo(() => {
    const c = { active: 0, expired: 0, revoked: 0, suspended: 0 }
    for (const p of personnel) c[effectiveStatus(p, simTime)]++
    return c
  }, [personnel, simTime])
  const list = useMemo(
    () =>
      personnel.filter((p) => {
        if (filter !== 'all' && effectiveStatus(p, simTime) !== filter) return false
        const q = query.trim().toLowerCase()
        return !q || [p.id, p.name, p.department, p.credentialRef].some((x) => x.toLowerCase().includes(q))
      }),
    [personnel, filter, query, simTime],
  )
  const selected = personnel.find((p) => p.id === selectedId)
  const totalVer = vstats.granted + vstats.denied + vstats.error
  const shownVer = verifications.filter((v) => verFilter === 'all' || v.result === verFilter)

  const doAction = (action: 'revoke' | 'reinstate' | 'renew' | 'suspend') => {
    if (!selected) return
    const err = updateCredential(selected.id, action, revokeReason)
    setActionMsg(err ? t(err as never) : t(`id.done.${action}`, { id: selected.id }))
    if (!err) setRevokeReason('')
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="panel flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 text-[13px]">
        <span className="flex items-center gap-2 font-display text-[15px] font-semibold">
          <KeyRound size={16} className="text-orange" /> {t('id.title')}
        </span>
        <span className="text-muted">{t('id.concept')}</span>
        <span className="ms-auto flex gap-2">
          <KindBadge kind="synthetic" />
          <KindBadge kind="rule" />
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label={t('id.registered')} value={personnel.length} accent="#00D9FF" />
        <Stat label={t('cred.active')} value={counts.active} accent="#22C55E" />
        <Stat label={t('cred.expired')} value={counts.expired} accent="#F59E0B" />
        <Stat label={`${t('cred.revoked')} / ${t('cred.suspended')}`} value={`${counts.revoked} / ${counts.suspended}`} accent="#EF4444" />
        <Stat
          label={t('id.verifications')}
          value={totalVer}
          detail={t('id.deniedRate', { pct: totalVer ? ((vstats.denied / totalVer) * 100).toFixed(1) : '0.0' })}
          accent="#e24d8b"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,1fr)]">
        <Panel
          title={t('id.directory')}
          actions={
            <>
              <input className="field h-8 min-h-0 w-44 py-0 text-[12.5px]" placeholder={t('id.search')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('id.search')} />
              <Segmented
                label={t('common.status')}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: t('common.all') },
                  { value: 'active', label: t('cred.active') },
                  { value: 'expired', label: t('cred.expired') },
                  { value: 'revoked', label: t('cred.revoked') },
                  { value: 'suspended', label: t('cred.suspended') },
                ]}
              />
            </>
          }
          bodyClassName="max-h-[460px] overflow-auto"
        >
          {!list.length ? (
            <Empty title={t('id.noMatch')} hint={t('id.noMatchHint')} />
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('common.id')}</th>
                  <th>{t('id.name')}</th>
                  <th>{t('id.department')}</th>
                  <th>{t('id.credentialRef')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('id.expires')}</th>
                  <th>{t('id.zones')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((p) => (
                  <tr key={p.id} data-selected={p.id === selectedId} className="cursor-pointer" onClick={() => (setSelectedId(p.id), setActionMsg(null))}>
                    <td className="font-mono">{p.id}</td>
                    <td>
                      <div className="whitespace-nowrap">{p.name}</div>
                      <div className="text-[11.5px] text-muted">{t(`svc.${p.service}`)}</div>
                    </td>
                    <td>{p.department}</td>
                    <td className="font-mono text-[12px]">{p.credentialRef}</td>
                    <td>
                      <CredStatus status={effectiveStatus(p, simTime)} />
                    </td>
                    <td className="font-mono text-[12px]">{fmtDate(p.expiresAt)}</td>
                    <td className="font-mono text-[11.5px] whitespace-normal text-muted">{p.zones.join(' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title={t('id.badge')} code={selected?.id}>
          {selected ? (
            <>
              <BadgeCard p={selected} now={simTime} />
              <div className="mt-4 grid grid-cols-2 gap-y-1.5 text-[12.5px]">
                <span className="text-muted">{t('id.fingerprint')}</span>
                <span className="font-mono">{selected.fingerprint}</span>
                <span className="text-muted">{t('id.issued')}</span>
                <span className="font-mono">{fmtDate(selected.issuedAt)}</span>
                {selected.revokeReason && (
                  <>
                    <span className="text-muted">{t('id.revokeReason')}</span>
                    <span>{selected.revokeReason}</span>
                  </>
                )}
              </div>
              <p className="mt-2 text-[11.5px] text-dim">{t('id.fingerprintNote')}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                {selected.status === 'active' && (
                  <>
                    <input className="field h-8 min-h-0 flex-1 py-0 text-[12.5px]" placeholder={t('id.reasonPlaceholder')} value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} aria-label={t('id.revokeReason')} />
                    <Button size="sm" variant="danger" icon={<Ban size={14} />} onClick={() => doAction('revoke')}>
                      {t('id.revoke')}
                    </Button>
                    <Button size="sm" icon={<ShieldOff size={14} />} onClick={() => doAction('suspend')}>
                      {t('id.suspend')}
                    </Button>
                  </>
                )}
                {(selected.status === 'revoked' || selected.status === 'suspended') && (
                  <Button size="sm" variant="success" icon={<BadgeCheck size={14} />} onClick={() => doAction('reinstate')}>
                    {t('id.reinstate')}
                  </Button>
                )}
                {selected.status !== 'revoked' && (
                  <Button size="sm" icon={<RefreshCcw size={14} />} onClick={() => doAction('renew')}>
                    {t('id.renew')}
                  </Button>
                )}
              </div>
              {actionMsg && (
                <p className="mt-2 text-[12.5px] text-muted" role="status">
                  {actionMsg}
                </p>
              )}
            </>
          ) : (
            <Empty title={t('id.selectPerson')} />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={t('id.verifySim')} actions={<KindBadge kind="rule" />}>
          <div className="flex flex-col gap-3">
            <Field label={t('id.checkpoint')}>
              <select className="field" value={cp} onChange={(e) => setCp(e.target.value)}>
                {checkpoints.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <div className="flex items-center gap-2 text-[12px] text-muted">
              {t('id.readerHealth')} <Meter value={checkpoints.find((c) => c.id === cp)?.readerHealth ?? 1} />
            </div>
            <Field label={t('id.presented')}>
              <select className="field" value={presented} onChange={(e) => setPresented(e.target.value)}>
                {personnel.map((p) => (
                  <option key={p.id} value={p.credentialRef}>
                    {p.id} · {p.name} ({t(`cred.${effectiveStatus(p, simTime)}`)})
                  </option>
                ))}
                <option value="__unregistered__">{t('id.unregistered')}</option>
              </select>
            </Field>
            <Button
              variant="primary"
              icon={<Nfc size={15} />}
              onClick={() => {
                const ref = presented === '__unregistered__' ? randomRef() : presented
                const v = operatorVerify(cp, ref)
                if (v) setLastResult(v)
              }}
            >
              {t('id.tap')}
            </Button>
            <p className="text-[11.5px] text-dim">{t('id.noRadio')}</p>
            {lastResult && <VerificationResult v={lastResult} />}
          </div>
        </Panel>

        <Panel title={t('id.register')}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              const r = register(form)
              if (r.error) setFormMsg({ ok: false, text: t(r.error as never) })
              else {
                setFormMsg({ ok: true, text: t('id.registeredOk', { id: r.id! }) })
                setSelectedId(r.id!)
                setForm((f) => ({ ...f, name: '' }))
              }
            }}
          >
            <Field label={t('id.name')}>
              <input className="field" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('id.namePlaceholder')} required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('id.service')}>
                <select className="field" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value as ServiceBranch })}>
                  <option value="officer">{t('svc.officer')}</option>
                  <option value="enlisted">{t('svc.enlisted')}</option>
                </select>
              </Field>
              <Field label={t('id.validity')}>
                <input className="field" type="number" min={1} max={1825} value={form.validDays} onChange={(e) => setForm({ ...form, validDays: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label={t('id.department')}>
              <select className="field" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
                {DEPARTMENTS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-1.5 text-[12.5px] text-muted">
              <legend className="mb-1.5">{t('id.zones')}</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {checkpoints.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 text-ink">
                    <input
                      type="checkbox"
                      checked={form.zones.includes(c.id)}
                      onChange={(e) => setForm({ ...form, zones: e.target.checked ? [...form.zones, c.id] : form.zones.filter((z) => z !== c.id) })}
                      className="accent-[#FF6A00]"
                    />
                    <span className="font-mono text-[12px]">{c.id}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" variant="primary" icon={<UserPlus size={15} />}>
              {t('id.registerBtn')}
            </Button>
            {formMsg && (
              <p className={cx('text-[12.5px]', formMsg.ok ? 'text-[#6ee79a]' : 'text-[#ff8a8a]')} role="status">
                {formMsg.text}
              </p>
            )}
          </form>
        </Panel>

        <Panel title={t('id.privacy')}>
          <ul className="flex list-disc flex-col gap-2 ps-4 text-[13px] text-muted marker:text-orange">
            <li>{t('id.p1')}</li>
            <li>{t('id.p2')}</li>
            <li>{t('id.p3')}</li>
            <li>{t('id.p4')}</li>
          </ul>
        </Panel>
      </div>

      <Panel
        title={t('id.history')}
        actions={
          <Segmented
            label={t('id.result')}
            value={verFilter}
            onChange={setVerFilter}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'granted', label: t('ver.granted') },
              { value: 'denied', label: t('ver.denied') },
              { value: 'error', label: t('ver.error') },
            ]}
          />
        }
        bodyClassName="max-h-[380px] overflow-auto"
      >
        {!shownVer.length ? (
          <Empty title={t('id.noVer')} hint={t('id.noVerHint')} />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('common.id')}</th>
                <th>{t('common.time')}</th>
                <th>{t('id.checkpoint')}</th>
                <th>{t('id.credentialRef')}</th>
                <th>{t('id.holder')}</th>
                <th>{t('id.result')}</th>
                <th>{t('id.reason')}</th>
                <th>{t('id.initiatedBy')}</th>
              </tr>
            </thead>
            <tbody>
              {shownVer.slice(0, 150).map((v) => (
                <tr key={v.id}>
                  <td className="font-mono">{v.id}</td>
                  <td className="font-mono">{fmtTime(v.ts)}</td>
                  <td className="font-mono">{v.checkpointId}</td>
                  <td className="font-mono text-[12px]">{v.presentedRef}</td>
                  <td className="font-mono">{v.personnelId ?? '—'}</td>
                  <td>
                    <span className={cx('inline-flex items-center gap-1', v.result === 'granted' ? 'text-[#6ee79a]' : v.result === 'error' ? 'text-warn' : 'text-[#ff8a8a]')}>
                      {v.result === 'granted' ? <CircleCheck size={13} /> : v.result === 'error' ? <TriangleAlert size={13} /> : <CircleX size={13} />}
                      {t(`ver.${v.result}`)}
                    </span>
                  </td>
                  <td>{t(`reason.${v.reason}`)}</td>
                  <td className="text-muted">{t(`by.${v.initiatedBy}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}
