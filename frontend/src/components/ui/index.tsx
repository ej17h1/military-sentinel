import { AlertOctagon, AlertTriangle, ChevronUp, Info, ShieldAlert, X } from 'lucide-react'
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useT, type TKey } from '../../i18n'
import { CATEGORY_COLOR, DEVICE_COLOR, SEVERITY_COLOR, SOURCE_COLOR } from '../../lib/colors'
import type { Category, DeviceStatus, Engine, Severity, Source } from '../../types'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

export function Panel({
  title,
  code,
  actions,
  children,
  className,
  bodyClassName,
  hud,
  id,
}: {
  title?: ReactNode
  code?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  hud?: boolean
  id?: string
}) {
  return (
    <section id={id} className={cx('panel flex min-h-0 flex-col', hud && 'hud', className)} aria-label={typeof title === 'string' ? title : undefined}>
      {(title || actions) && (
        <header className="flex min-h-[42px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2">
          {title && <h2 className="font-display text-[15px] font-semibold tracking-[0.01em] text-ink">{title}</h2>}
          {code && <span className="font-mono text-[11px] text-dim">{code}</span>}
          {actions && <div className="ms-auto flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('min-h-0 flex-1', bodyClassName ?? 'p-4')}>{children}</div>
    </section>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success'
export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; icon?: ReactNode }) {
  const styles: Record<Variant, string> = {
    primary: 'bg-orange text-[#140800] hover:bg-orange-soft border-orange font-semibold',
    secondary: 'bg-panel-2 text-ink border-line-strong hover:border-cyan/60 hover:text-white',
    ghost: 'bg-transparent text-muted border-transparent hover:text-ink hover:bg-panel-2',
    danger: 'bg-transparent text-[#ff8a8a] border-crit/50 hover:bg-crit/10',
    success: 'bg-transparent text-[#6ee79a] border-ok/50 hover:bg-ok/10',
  }
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-[4px] border transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : 'h-9 px-3.5 text-[13.5px]',
        styles[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
}

export function Dot({ color, pulse, size = 8 }: { color: string; pulse?: boolean; size?: number }) {
  return (
    <span
      aria-hidden
      className={cx('inline-block shrink-0 rounded-full', pulse && 'pulse-dot')}
      style={{ width: size, height: size, background: color }}
    />
  )
}

export function SourceTag({ source }: { source: Source }) {
  const t = useT()
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Dot color={SOURCE_COLOR[source]} />
      {t(`src.${source}`)}
    </span>
  )
}

export function CategoryTag({ category, muted }: { category: Category; muted?: boolean }) {
  const t = useT()
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap', muted && 'text-muted')}>
      <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-[2px]" style={{ background: CATEGORY_COLOR[category] }} />
      {t(`cat.${category}`)}
    </span>
  )
}

const SEV_ICON: Record<Severity, ReactNode> = {
  info: <Info size={13} />,
  low: <ChevronUp size={13} />,
  medium: <AlertTriangle size={13} />,
  high: <ShieldAlert size={13} />,
  critical: <AlertOctagon size={13} />,
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const t = useT()
  const c = SEVERITY_COLOR[severity]
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] border px-1.5 py-[1px] text-[12px] font-medium"
      style={{ color: c, borderColor: `${c}66`, background: `${c}14` }}
    >
      {SEV_ICON[severity]}
      {t(`sev.${severity}`)}
    </span>
  )
}

export function DeviceStatusTag({ status }: { status: DeviceStatus }) {
  const t = useT()
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Dot color={DEVICE_COLOR[status]} pulse={status === 'offline'} />
      {t(`dev.${status}`)}
    </span>
  )
}

/** Distinguishes genuine ML output, rule-based logic and synthetic data everywhere they appear. */
export function KindBadge({ kind, engine }: { kind: 'ml' | 'rule' | 'synthetic'; engine?: Engine }) {
  const t = useT()
  const styles = {
    ml: 'text-cyan border-cyan/40 bg-cyan/8',
    rule: 'text-[#c4b5fd] border-[#c4b5fd]/40 bg-[#c4b5fd]/8',
    synthetic: 'text-muted border-line-strong bg-panel-2',
  }
  const label =
    kind === 'ml'
      ? engine
        ? t(engine === 'browser:logistic_regression' ? 'kind.mlBrowser' : engine === 'backend:random_forest' ? 'kind.mlRf' : 'kind.mlLr')
        : t('kind.ml')
      : kind === 'rule'
        ? t('kind.rule')
        : t('kind.synthetic')
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-[3px] border px-1.5 py-[1px] font-mono text-[10.5px] uppercase tracking-wide', styles[kind])}>{label}</span>
}

export function Meter({ value, color, label, width = 'w-24' }: { value: number; color?: string; label?: string; width?: string }) {
  const v = Math.max(0, Math.min(1, value))
  const c = color ?? (v >= 0.7 ? '#22C55E' : v >= 0.3 ? '#F59E0B' : '#EF4444')
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cx('relative h-1.5 overflow-hidden rounded-full bg-panel-3', width)} role="meter" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v * 100}%`, background: c }} />
      </span>
      <span className="font-mono text-[12px] text-muted">{Math.round(v * 100)}%</span>
    </span>
  )
}

export function Stat({ label, value, detail, accent, icon }: { label: string; value: ReactNode; detail?: ReactNode; accent?: string; icon?: ReactNode }) {
  return (
    <div className="panel relative flex min-w-0 flex-col gap-1 overflow-hidden px-4 py-3">
      <span aria-hidden className="absolute inset-y-3 start-0 w-[3px] rounded-e" style={{ background: accent ?? 'var(--color-line-strong)' }} />
      <span className="flex items-center gap-1.5 truncate text-[12.5px] text-muted">
        {icon}
        {label}
      </span>
      <span className="font-display text-[28px] font-semibold leading-none tracking-tight text-ink ltr-nums">{value}</span>
      {detail && <span className="truncate text-[12px] text-muted">{detail}</span>}
    </div>
  )
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-2 px-6 py-8 text-center">
      <p className="font-display text-[15px] font-medium text-ink/90">{title}</p>
      {hint && <p className="max-w-[46ch] text-[13px] text-muted">{hint}</p>}
      {action}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-[4px] border border-line-strong bg-bg p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-7 rounded-[3px] px-2.5 text-[12.5px] transition-colors',
            value === o.value ? 'bg-panel-3 text-ink shadow-[inset_0_-2px_0_var(--color-orange)]' : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-[12.5px] text-muted">
      <span>{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-dim">{hint}</span>}
    </label>
  )
}

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  const t = useT()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button type="button" aria-label={t('common.close')} className="absolute inset-0 bg-black/55" onClick={onClose} />
      <div className="alert-in relative flex h-full w-full max-w-[560px] flex-col border-s border-line-strong bg-panel shadow-2xl">
        <header className="flex items-center gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0 flex-1 font-display text-[17px] font-semibold">{title}</div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label={t('common.close')} icon={<X size={16} />} />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  )
}

export function KeyValue({ items }: { items: [TKey | string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 truncate text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
