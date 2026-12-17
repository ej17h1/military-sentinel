import { Eye, Layers3, Minus, Plus, RotateCcw, Tag, Waypoints } from 'lucide-react'
import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useT } from '../../i18n'
import { fmtTime } from '../../lib/format'
import { BUILDINGS, CAMERA_SPECS, CHECKPOINT_SPECS, GROUND_SENSOR_SPECS, gridRef, RADAR_SITE } from '../../sim/world'
import { useSim } from '../../store/useSim'
import { SiteMap2D } from '../map/SiteMap2D'
import { Button, CategoryTag, cx, DeviceStatusTag, Meter } from '../ui'
import type { SceneHandle, SceneLayers, Selection } from './SiteScene'

const SiteScene = lazy(() => import('./SiteScene'))

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: unknown) {
    console.warn('3D scene unavailable, using 2D map:', err)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Inspector({ sel, onClose }: { sel: NonNullable<Selection>; onClose: () => void }) {
  const t = useT()
  const camera = useSim((s) => (sel.kind === 'camera' ? s.cameras.find((c) => c.id === sel.id) : undefined))
  const sensor = useSim((s) => (sel.kind === 'sensor' ? s.sensors.find((c) => c.id === sel.id) : undefined))
  const radar = useSim((s) => (sel.kind === 'radar' ? s.radar : undefined))
  const checkpoint = useSim((s) => (sel.kind === 'checkpoint' ? s.checkpoints.find((c) => c.id === sel.id) : undefined))
  const cluster = useSim((s) => (sel.kind === 'cluster' ? s.clusters.find((c) => c.id === sel.id) : undefined))
  const verifications = useSim((s) => s.verifications)
  const building = sel.kind === 'building' ? BUILDINGS.find((b) => b.id === sel.id) : undefined
  const spec =
    sel.kind === 'camera'
      ? CAMERA_SPECS.find((c) => c.id === sel.id)
      : sel.kind === 'sensor'
        ? GROUND_SENSOR_SPECS.find((c) => c.id === sel.id)
        : sel.kind === 'checkpoint'
          ? CHECKPOINT_SPECS.find((c) => c.id === sel.id)
          : sel.kind === 'radar'
            ? RADAR_SITE
            : building ?? (cluster ? { name: cluster.id, x: cluster.centroid.x, y: cluster.centroid.y } : undefined)
  const row = (k: string, v: ReactNode) => (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-muted">{k}</span>
      <span className="min-w-0 truncate text-end">{v}</span>
    </div>
  )
  return (
    <div className="panel absolute bottom-3 start-3 z-10 w-[300px] p-3 text-[12.5px] shadow-xl">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="font-mono text-[12px] text-cyan">{sel.id}</span>
        <span className="truncate font-display text-[14px] font-semibold">{spec && 'name' in spec ? spec.name : ''}</span>
        <button type="button" onClick={onClose} className="ms-auto text-muted hover:text-ink" aria-label={t('common.close')}>
          ×
        </button>
      </div>
      {spec && row(t('site.grid'), <span className="font-mono">{gridRef(spec)}</span>)}
      {camera && (
        <>
          {row(t('common.status'), <DeviceStatusTag status={camera.status} />)}
          {row(t('common.health'), <Meter value={camera.health} />)}
          {row(t('cam.activity'), camera.activity ? t(`sub.${camera.activity.kind}`) : t('cam.noActivity'))}
          <Link className="mt-1 inline-block text-cyan hover:underline" to={`/cameras?cam=${camera.id}`}>
            {t('site.openCamera')}
          </Link>
        </>
      )}
      {sensor && (
        <>
          {row(t('common.type'), t(`gs.${sensor.type}`))}
          {row(t('common.status'), <DeviceStatusTag status={sensor.status} />)}
          {row(t('gs.battery'), <Meter value={sensor.battery / 100} />)}
          <Link className="mt-1 inline-block text-cyan hover:underline" to={`/sensors?id=${sensor.id}`}>
            {t('site.openSensor')}
          </Link>
        </>
      )}
      {radar && (
        <>
          {row(t('common.status'), <DeviceStatusTag status={radar.status} />)}
          {row(t('radar.tracks'), radar.contacts.length)}
          {row(t('radar.sweeps'), radar.sweepCount)}
          <Link className="mt-1 inline-block text-cyan hover:underline" to="/radar">
            {t('site.openRadar')}
          </Link>
        </>
      )}
      {checkpoint && (
        <>
          {row(t('id.readerHealth'), <Meter value={checkpoint.readerHealth} />)}
          {row(t('id.verifications'), verifications.filter((v) => v.checkpointId === checkpoint.id).length)}
          <Link className="mt-1 inline-block text-cyan hover:underline" to="/sentinel-id">
            {t('site.openIdentity')}
          </Link>
        </>
      )}
      {cluster && (
        <>
          {row(t('fusion.fused'), <CategoryTag category={cluster.fusedCategory} />)}
          {row(t('fusion.sources'), cluster.sources.map((s) => t(`src.${s}`)).join(', '))}
          {row(t('fusion.updated'), <span className="font-mono">{fmtTime(cluster.updatedAt)}</span>)}
          <p className="mt-1 text-[11.5px] text-muted">{t('fusion.identityNote')}</p>
          <Link className="mt-1 inline-block text-cyan hover:underline" to={`/fusion?id=${cluster.id}`}>
            {t('site.openFusion')}
          </Link>
        </>
      )}
      {building && row(t('site.footprint'), `${building.w} × ${building.d} m`)}
    </div>
  )
}

export function SiteView({ compact, className }: { compact?: boolean; className?: string }) {
  const t = useT()
  const webgl = useMemo(hasWebGL, [])
  const [layers, setLayers] = useState<SceneLayers>({ labels: !compact, coverage: true, events: true, fusion: true })
  const [sel, setSel] = useState<Selection>(null)
  const handle = useRef<SceneHandle | null>(null)
  const toggle = (k: keyof SceneLayers) => setLayers((l) => ({ ...l, [k]: !l[k] }))
  const fallback = (
    <div className="h-full w-full p-2">
      <SiteMap2D onSelect={(s) => setSel(s)} selected={sel?.id} />
    </div>
  )
  const layerBtn = (k: keyof SceneLayers, icon: ReactNode, label: string) => (
    <button
      type="button"
      onClick={() => toggle(k)}
      aria-pressed={layers[k]}
      className={cx('flex h-7 items-center gap-1.5 rounded-[3px] border px-2 text-[12px]', layers[k] ? 'border-cyan/50 bg-cyan/10 text-ink' : 'border-line text-muted')}
    >
      {icon}
      {label}
    </button>
  )
  return (
    <div className={cx('relative h-full min-h-[320px] w-full overflow-hidden rounded-[5px] bg-[#070b12]', className)}>
      {webgl ? (
        <SceneBoundary fallback={fallback}>
          <Suspense fallback={<div className="grid h-full place-items-center text-[13px] text-muted">{t('site.loading')}</div>}>
            <SiteScene layers={layers} onSelect={setSel} handleRef={handle} />
          </Suspense>
        </SceneBoundary>
      ) : (
        fallback
      )}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2">
        <div className="pointer-events-auto flex flex-wrap gap-1.5 rounded-[4px] bg-bg/70 p-1 backdrop-blur">
          {layerBtn('labels', <Tag size={13} />, t('site.labels'))}
          {layerBtn('coverage', <Eye size={13} />, t('site.coverage'))}
          {layerBtn('events', <Waypoints size={13} />, t('site.events'))}
          {layerBtn('fusion', <Layers3 size={13} />, t('site.fusion'))}
        </div>
        {webgl && (
          <div className="pointer-events-auto ms-auto flex gap-1.5 rounded-[4px] bg-bg/70 p-1 backdrop-blur">
            <Button size="sm" variant="ghost" onClick={() => handle.current?.zoom(0.75)} aria-label={t('site.zoomIn')} icon={<Plus size={14} />} />
            <Button size="sm" variant="ghost" onClick={() => handle.current?.zoom(1.33)} aria-label={t('site.zoomOut')} icon={<Minus size={14} />} />
            <Button size="sm" variant="ghost" onClick={() => handle.current?.reset()} icon={<RotateCcw size={14} />}>
              {t('site.reset')}
            </Button>
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-end justify-between gap-2">
        {!sel && webgl ? <div className="rounded-[3px] bg-bg/70 px-2 py-1 text-[11.5px] text-muted">{t('site.hint')}</div> : <span />}
        <div className="rounded-[3px] bg-bg/70 px-2 py-1 text-[11px] text-dim">{t('site.fictional')}</div>
      </div>
      {sel && <Inspector sel={sel} onClose={() => setSel(null)} />}
    </div>
  )
}
