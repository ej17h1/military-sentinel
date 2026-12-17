import {
  Activity,
  BarChart3,
  BookOpen,
  BrainCircuit,
  Camera,
  Box,
  Gauge,
  IdCard,
  Languages,
  Layers,
  Pause,
  Play,
  Radar,
  Radio,
  Siren,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useT, type TKey } from '../../i18n'
import { SEVERITY_COLOR } from '../../lib/colors'
import { fmtDateTime } from '../../lib/format'
import { activeAlerts } from '../../sim/incidents'
import { STATIC_DEPLOY } from '../../services/api'
import { useSim } from '../../store/useSim'
import type { Incident } from '../../types'
import { Button, cx, Dot, SeverityBadge } from '../ui'

interface NavItem {
  to: string
  key: TKey
  icon: ReactNode
}

const NAV: { group: TKey; items: NavItem[] }[] = [
  {
    group: 'navg.overview',
    items: [
      { to: '/', key: 'nav.command', icon: <Gauge size={17} /> },
      { to: '/site', key: 'nav.site', icon: <Box size={17} /> },
    ],
  },
  {
    group: 'navg.sources',
    items: [
      { to: '/radar', key: 'nav.radar', icon: <Radar size={17} /> },
      { to: '/cameras', key: 'nav.cameras', icon: <Camera size={17} /> },
      { to: '/sensors', key: 'nav.sensors', icon: <Radio size={17} /> },
      { to: '/sentinel-id', key: 'nav.identity', icon: <IdCard size={17} /> },
    ],
  },
  {
    group: 'navg.analysis',
    items: [
      { to: '/ai', key: 'nav.ai', icon: <BrainCircuit size={17} /> },
      { to: '/fusion', key: 'nav.fusion', icon: <Layers size={17} /> },
    ],
  },
  {
    group: 'navg.operations',
    items: [
      { to: '/incidents', key: 'nav.incidents', icon: <Siren size={17} /> },
      { to: '/simulation', key: 'nav.simulation', icon: <SlidersHorizontal size={17} /> },
      { to: '/reports', key: 'nav.reports', icon: <BarChart3 size={17} /> },
      { to: '/docs', key: 'nav.docs', icon: <BookOpen size={17} /> },
    ],
  },
]

export const ROUTE_TITLES: Record<string, TKey> = Object.fromEntries(NAV.flatMap((g) => g.items.map((i) => [i.to, i.key])))

function Emblem() {
  return (
    <svg viewBox="0 0 64 64" width="34" height="34" aria-hidden>
      <path d="M32 5 55 13.5v16.5c0 14.5-9.8 24-23 29C18.8 54 9 44.5 9 30V13.5Z" fill="none" stroke="#FF6A00" strokeWidth="3.5" strokeLinejoin="round" />
      <circle cx="32" cy="31" r="12" fill="none" stroke="#00D9FF" strokeWidth="2.5" />
      <circle cx="32" cy="31" r="5.5" fill="none" stroke="#00D9FF" strokeOpacity=".45" strokeWidth="1.5" />
      <path d="M32 31 42 21" stroke="#00D9FF" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="31" r="2.4" fill="#F5F7FA" />
    </svg>
  )
}

function Sidebar() {
  const t = useT()
  const alerts = useSim((s) => activeAlerts(s.incidents).length)
  return (
    <aside className="flex w-[232px] shrink-0 flex-col border-e border-line bg-[#0b111b]/90 max-lg:w-[64px]">
      <div className="flex items-center gap-3 px-4 pb-4 pt-5 max-lg:justify-center max-lg:px-2">
        <Emblem />
        <div className="min-w-0 max-lg:hidden">
          <div className="font-display text-[17px] font-bold leading-tight tracking-[0.06em] text-ink">MILITARY SENTINEL</div>
          <div className="text-[11px] leading-snug text-muted">{t('brand.tagline')}</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 pb-4" aria-label={t('nav.label')}>
        {NAV.map((g) => (
          <div key={g.group} className="mt-3">
            <div className="px-3 pb-1 text-[11px] font-medium text-dim max-lg:hidden">{t(g.group)}</div>
            {g.items.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                end={it.to === '/'}
                title={t(it.key)}
                className={({ isActive }) =>
                  cx(
                    'relative flex h-9 items-center gap-3 rounded-[4px] px-3 text-[13.5px] transition-colors max-lg:justify-center',
                    isActive ? 'bg-panel-2 text-ink' : 'text-muted hover:bg-panel/70 hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span aria-hidden className="absolute inset-y-1.5 start-0 w-[3px] rounded-e bg-orange" />}
                    <span className={isActive ? 'text-orange' : ''}>{it.icon}</span>
                    <span className="truncate max-lg:hidden">{t(it.key)}</span>
                    {it.to === '/incidents' && alerts > 0 && (
                      <span className="ms-auto rounded-[3px] bg-crit px-1.5 font-mono text-[11px] font-semibold text-white max-lg:absolute max-lg:end-1 max-lg:top-1 max-lg:ms-0">
                        {alerts}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-line px-4 py-3 text-[11px] leading-snug text-dim max-lg:hidden">{t('brand.disclaimer')}</div>
    </aside>
  )
}

function TopBar() {
  const t = useT()
  const loc = useLocation()
  const navigate = useNavigate()
  const simTime = useSim((s) => s.simTime)
  const running = useSim((s) => s.running)
  const speed = useSim((s) => s.speed)
  const scenarioId = useSim((s) => s.scenarioId)
  const backend = useSim((s) => s.backend.status)
  const inference = useSim((s) => s.settings.inference)
  const lang = useSim((s) => s.settings.lang)
  const operator = useSim((s) => s.settings.operator)
  const alerts = useSim((s) => activeAlerts(s.incidents).length)
  const setRunning = useSim((s) => s.setRunning)
  const setLang = useSim((s) => s.setLang)
  const setOperator = useSim((s) => s.setOperator)
  const [opDraft, setOpDraft] = useState(operator)
  useEffect(() => setOpDraft(operator), [operator])
  const title = ROUTE_TITLES[loc.pathname] ?? 'nav.command'
  const backendLabel = STATIC_DEPLOY
    ? t('top.backendStatic')
    : backend === 'online'
      ? inference === 'browser'
        ? t('top.backendOnlineBrowser')
        : t('top.backendOnline')
      : backend === 'unknown'
        ? t('top.backendChecking')
        : t('top.backendOffline')
  return (
    <header className="flex min-h-[58px] flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-[#0b111b]/80 px-5 py-2 backdrop-blur">
      <h1 className="font-display text-[20px] font-semibold tracking-[0.01em]">{t(title)}</h1>
      <div className="flex items-center gap-3 rounded-[4px] border border-line bg-bg/70 px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-[12px] font-medium" style={{ color: running ? '#22C55E' : '#F59E0B' }}>
          <Dot color={running ? '#22C55E' : '#F59E0B'} pulse={running} />
          {running ? t('sim.running') : t('sim.paused')}
        </span>
        <span className="font-mono text-[13px] text-ink" aria-label={t('top.simClock')}>
          {fmtDateTime(simTime)}
        </span>
        <span className="font-mono text-[12px] text-muted">×{speed}</span>
        <Button
          size="sm"
          variant={running ? 'secondary' : 'primary'}
          onClick={() => setRunning(!running)}
          icon={running ? <Pause size={14} /> : <Play size={14} />}
          aria-label={running ? t('sim.pause') : t('sim.start')}
        >
          {running ? t('sim.pause') : t('sim.start')}
        </Button>
      </div>
      <button type="button" onClick={() => navigate('/simulation')} className="flex items-center gap-2 text-[13px] text-muted hover:text-ink">
        <Activity size={15} className="text-cyan" />
        <span className="max-w-[220px] truncate">{t(`scenario.${scenarioId}`)}</span>
      </button>
      <div className="ms-auto flex flex-wrap items-center gap-3">
        <span
          className="flex items-center gap-1.5 rounded-[4px] border border-line px-2 py-1 text-[12px]"
          title={STATIC_DEPLOY ? t('top.backendTipStatic') : backend === 'online' ? t('top.backendTipOn') : t('top.backendTipOff')}
        >
          <Dot color={backend === 'online' ? '#22C55E' : backend === 'unknown' ? '#8B97A8' : '#F59E0B'} />
          {backendLabel}
        </span>
        <button
          type="button"
          onClick={() => navigate('/incidents')}
          className={cx('flex items-center gap-1.5 rounded-[4px] border px-2 py-1 text-[12px]', alerts ? 'border-crit/60 text-[#ff9a9a]' : 'border-line text-muted')}
          aria-label={t('top.alerts', { n: alerts })}
        >
          <Siren size={14} />
          <span className="font-mono">{alerts}</span>
          <span className="max-xl:hidden">{t('top.alertsShort')}</span>
        </button>
        <label className="flex items-center gap-1.5 text-[12px] text-muted">
          <span className="max-xl:hidden">{t('top.operator')}</span>
          <input
            className="field h-7 min-h-0 w-[120px] py-0 font-mono text-[12px]"
            value={opDraft}
            onChange={(e) => setOpDraft(e.target.value)}
            onBlur={() => setOperator(opDraft)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            aria-label={t('top.operator')}
          />
        </label>
        <Button size="sm" variant="ghost" icon={<Languages size={15} />} onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} aria-label={t('top.language')}>
          {lang === 'en' ? 'العربية' : 'English'}
        </Button>
      </div>
    </header>
  )
}

function Toasts() {
  const t = useT()
  const navigate = useNavigate()
  const newest = useSim((s) => s.incidents[0])
  const seen = useRef<Set<string>>(new Set())
  const primed = useRef(false)
  const [items, setItems] = useState<Incident[]>([])
  useEffect(() => {
    if (!newest) return
    if (!primed.current) {
      primed.current = true
      seen.current.add(newest.id)
      return
    }
    if (seen.current.has(newest.id)) return
    seen.current.add(newest.id)
    if (newest.severity === 'high' || newest.severity === 'critical') {
      setItems((prev) => [newest, ...prev].slice(0, 3))
      const id = newest.id
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== id)), 7000)
    }
  }, [newest])
  if (!items.length) return null
  return (
    <div className="pointer-events-none fixed bottom-12 end-5 z-40 flex w-[340px] flex-col gap-2" aria-live="polite">
      {items.map((inc) => (
        <div key={inc.id} className="alert-in pointer-events-auto panel border-s-[3px] p-3 shadow-xl" style={{ borderInlineStartColor: SEVERITY_COLOR[inc.severity] }}>
          <div className="flex items-center gap-2">
            <SeverityBadge severity={inc.severity} />
            <span className="font-mono text-[12px] text-muted">{inc.id}</span>
            <button type="button" className="ms-auto text-muted hover:text-ink" aria-label={t('common.dismiss')} onClick={() => setItems((p) => p.filter((x) => x.id !== inc.id))}>
              <X size={14} />
            </button>
          </div>
          <p className="mt-1.5 text-[13px]">
            {t(`cat.${inc.category}`)} · {inc.sensorId} · {t(`sector.${inc.sector}`)}
          </p>
          <button type="button" className="mt-1 text-[12.5px] text-cyan hover:underline" onClick={() => navigate(`/incidents?id=${inc.id}`)}>
            {t('toast.review')}
          </button>
        </div>
      ))}
    </div>
  )
}

function Footer() {
  const t = useT()
  const total = useSim((s) => s.stats.eventsTotal)
  const backend = useSim((s) => s.backend.status)
  const inference = useSim((s) => s.settings.inference)
  const engine = backend === 'online' && inference !== 'browser' ? t('foot.engineBackend') : t('foot.engineBrowser')
  return (
    <footer className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-line bg-[#0b111b]/90 px-5 py-2 text-[11.5px] text-muted">
      <span className="text-orange">{t('foot.notice')}</span>
      <span>{t('foot.humanLoop')}</span>
      <span className="ms-auto font-mono">
        {t('foot.events', { n: total.toLocaleString('en-US') })} · {engine}
      </span>
    </footer>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-0">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-h-0 flex-1 overflow-y-auto p-5" id="main">
          {children}
        </main>
        <Footer />
      </div>
      <Toasts />
    </div>
  )
}
