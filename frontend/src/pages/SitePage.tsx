import { Link } from 'react-router-dom'
import { SiteView } from '../components/three/SiteView'
import { DeviceStatusTag, KindBadge, Panel } from '../components/ui'
import { useT } from '../i18n'
import { BUILDINGS, gridRef, SITE } from '../sim/world'
import { useSim } from '../store/useSim'

export function SitePage() {
  const t = useT()
  const cameras = useSim((s) => s.cameras)
  const sensors = useSim((s) => s.sensors)
  const radar = useSim((s) => s.radar)
  const checkpoints = useSim((s) => s.checkpoints)
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Panel hud title={t('site.title')} code={SITE.name} actions={<KindBadge kind="synthetic" />} bodyClassName="p-2" className="min-h-[calc(100vh-150px)]">
        <SiteView className="h-full min-h-[620px]" />
      </Panel>
      <div className="flex min-w-0 flex-col gap-4">
        <Panel title={t('site.about')}>
          <p className="text-[13px] text-muted">{t('site.aboutText')}</p>
          <ul className="mt-3 flex flex-col gap-1 text-[12.5px] text-muted">
            <li>{t('site.ctlRotate')}</li>
            <li>{t('site.ctlPan')}</li>
            <li>{t('site.ctlZoom')}</li>
            <li>{t('site.ctlSelect')}</li>
          </ul>
        </Panel>
        <Panel title={t('site.assets')} bodyClassName="max-h-[340px] overflow-auto p-0">
          <table className="tbl">
            <tbody>
              <tr>
                <td className="font-mono">{radar.id}</td>
                <td>
                  <Link className="text-cyan hover:underline" to="/radar">
                    {t('src.radar')}
                  </Link>
                </td>
                <td>
                  <DeviceStatusTag status={radar.enabled ? radar.status : 'standby'} />
                </td>
              </tr>
              {cameras.map((c) => (
                <tr key={c.id}>
                  <td className="font-mono">{c.id}</td>
                  <td>
                    <Link className="text-cyan hover:underline" to={`/cameras?cam=${c.id}`}>
                      {t('src.camera')}
                    </Link>
                  </td>
                  <td>
                    <DeviceStatusTag status={c.status} />
                  </td>
                </tr>
              ))}
              {sensors.map((g) => (
                <tr key={g.id}>
                  <td className="font-mono">{g.id}</td>
                  <td>
                    <Link className="text-cyan hover:underline" to={`/sensors?id=${g.id}`}>
                      {t(`gs.${g.type}`)}
                    </Link>
                  </td>
                  <td>
                    <DeviceStatusTag status={g.status} />
                  </td>
                </tr>
              ))}
              {checkpoints.map((c) => (
                <tr key={c.id}>
                  <td className="font-mono">{c.id}</td>
                  <td>
                    <Link className="text-cyan hover:underline" to="/sentinel-id">
                      {t('id.checkpoint')}
                    </Link>
                  </td>
                  <td className="font-mono text-[12px] text-muted">{Math.round(c.readerHealth * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title={t('site.buildings')} bodyClassName="max-h-[300px] overflow-auto p-0">
          <table className="tbl">
            <tbody>
              {BUILDINGS.map((b) => (
                <tr key={b.id}>
                  <td className="font-mono">{b.id}</td>
                  <td>{t(`bld.${b.id}` as never)}</td>
                  <td className="font-mono text-[11.5px] text-muted">{gridRef(b)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </div>
  )
}
