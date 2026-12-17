import { ArrowDown, ArrowRight, Check, Minus } from 'lucide-react'
import type { ReactNode } from 'react'
import { KindBadge, Panel } from '../components/ui'
import { useT, type TKey } from '../i18n'
import { SOURCE_COLOR } from '../lib/colors'
import { useSim } from '../store/useSim'
import { SOURCES } from '../types'

function Code({ children }: { children: string }) {
  return (
    <pre dir="ltr" className="overflow-x-auto rounded-[4px] border border-line bg-bg px-3 py-2 text-start font-mono text-[12.5px] leading-relaxed text-ink">
      {children}
    </pre>
  )
}

function Stage({ title, body, kind }: { title: string; body: string; kind?: ReactNode }) {
  return (
    <div className="flex min-w-[150px] flex-1 flex-col gap-1 rounded-[4px] border border-line-strong bg-panel-2 px-3 py-2.5">
      <span className="flex flex-wrap items-center gap-2 font-display text-[14px] font-semibold">
        {title} {kind}
      </span>
      <span className="text-[12px] text-muted">{body}</span>
    </div>
  )
}

const FEATURES: { key: TKey; offline: boolean | 'partial'; online: boolean }[] = [
  { key: 'docs.f.sim', offline: true, online: true },
  { key: 'docs.f.browserMl', offline: true, online: true },
  { key: 'docs.f.backendMl', offline: false, online: true },
  { key: 'docs.f.iforest', offline: false, online: true },
  { key: 'docs.f.retrain', offline: false, online: true },
  { key: 'docs.f.sqlite', offline: false, online: true },
  { key: 'docs.f.localStorage', offline: true, online: true },
  { key: 'docs.f.exportLocal', offline: true, online: true },
  { key: 'docs.f.exportServer', offline: false, online: true },
]

export function DocsPage() {
  const t = useT()
  const backend = useSim((s) => s.backend.status)
  const mark = (v: boolean | 'partial') => (v ? <Check size={15} className="text-ok" aria-label={t('docs.yes')} /> : <Minus size={15} className="text-dim" aria-label={t('docs.no')} />)
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-4">
      <Panel title={t('docs.overview')}>
        <div className="flex max-w-[86ch] flex-col gap-2 text-[13.5px] leading-relaxed">
          <p>{t('docs.overview1')}</p>
          <p className="text-muted">{t('docs.overview2')}</p>
        </div>
      </Panel>

      <Panel title={t('docs.labels')}>
        <dl className="grid gap-3 text-[13px] md:grid-cols-3">
          <div className="flex flex-col gap-1.5 rounded-[4px] border border-line bg-bg/40 p-3">
            <dt>
              <KindBadge kind="ml" />
            </dt>
            <dd className="text-muted">{t('docs.labelMl')}</dd>
          </div>
          <div className="flex flex-col gap-1.5 rounded-[4px] border border-line bg-bg/40 p-3">
            <dt>
              <KindBadge kind="rule" />
            </dt>
            <dd className="text-muted">{t('docs.labelRule')}</dd>
          </div>
          <div className="flex flex-col gap-1.5 rounded-[4px] border border-line bg-bg/40 p-3">
            <dt>
              <KindBadge kind="synthetic" />
            </dt>
            <dd className="text-muted">{t('docs.labelSynthetic')}</dd>
          </div>
        </dl>
      </Panel>

      <Panel title={t('docs.architecture')}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {SOURCES.map((s) => (
              <div key={s} className="flex min-w-[150px] flex-1 flex-wrap items-center gap-2 rounded-[4px] border border-line bg-bg/40 px-3 py-2 text-[13px]">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: SOURCE_COLOR[s] }} />
                <span className="font-medium">{t(`src.${s}`)}</span>
                <KindBadge kind="synthetic" />
              </div>
            ))}
          </div>
          <ArrowDown size={16} className="mx-auto text-dim" aria-hidden />
          <div className="flex flex-wrap items-stretch gap-2">
            <Stage title={t('docs.s.pipeline')} body={t('docs.s.pipelineBody')} />
            <ArrowRight size={16} className="self-center text-dim rtl:rotate-180" aria-hidden />
            <Stage title={t('docs.s.ai')} body={t('docs.s.aiBody')} kind={<KindBadge kind="ml" />} />
            <ArrowRight size={16} className="self-center text-dim rtl:rotate-180" aria-hidden />
            <Stage title={t('docs.s.fusion')} body={t('docs.s.fusionBody')} kind={<KindBadge kind="rule" />} />
            <ArrowRight size={16} className="self-center text-dim rtl:rotate-180" aria-hidden />
            <Stage title={t('docs.s.incidents')} body={t('docs.s.incidentsBody')} kind={<KindBadge kind="rule" />} />
            <ArrowRight size={16} className="self-center text-dim rtl:rotate-180" aria-hidden />
            <Stage title={t('docs.s.operator')} body={t('docs.s.operatorBody')} />
          </div>
          <ArrowDown size={16} className="mx-auto text-dim" aria-hidden />
          <div className="grid gap-2 md:grid-cols-2">
            <Stage title={t('docs.s.browser')} body={t('docs.s.browserBody')} />
            <Stage title={t('docs.s.backend')} body={t('docs.s.backendBody')} />
          </div>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t('docs.ethics')}>
          <ul className="flex list-disc flex-col gap-2 ps-5 text-[13px] leading-relaxed">
            <li>{t('docs.e1')}</li>
            <li>{t('docs.e2')}</li>
            <li>{t('docs.e3')}</li>
            <li>{t('docs.e4')}</li>
            <li>{t('docs.e5')}</li>
            <li>{t('docs.e6')}</li>
          </ul>
        </Panel>
        <Panel title={t('docs.run')}>
          <div className="flex flex-col gap-2 text-[13px]">
            <p className="text-muted">{t('docs.runBackend')}</p>
            <Code>{`cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m app.ml.train          # synthetic dataset + models
uvicorn app.main:app --port 8000`}</Code>
            <p className="text-muted">{t('docs.runFrontend')}</p>
            <Code>{`cd frontend
npm install
npm run dev                      # http://localhost:5173`}</Code>
            <p className="text-muted">{t('docs.runBuilt')}</p>
            <Code>{`cd frontend && npm run build
cd ../backend && uvicorn app.main:app --port 8000   # http://localhost:8000`}</Code>
          </div>
        </Panel>
      </div>

      <Panel title={t('docs.features')} actions={<span className="text-[12px] text-muted">{t('docs.backendNow', { status: t(`backend.${backend}`) })}</span>} bodyClassName="p-0">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('docs.feature')}</th>
              <th>{t('docs.withoutBackend')}</th>
              <th>{t('docs.withBackend')}</th>
            </tr>
          </thead>
          <tbody>
            {FEATURES.map((f) => (
              <tr key={f.key}>
                <td>{t(f.key)}</td>
                <td>{mark(f.offline)}</td>
                <td>{mark(f.online)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title={t('docs.limits')}>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-[13px] leading-relaxed text-muted">
          <li>{t('docs.l1')}</li>
          <li>{t('docs.l2')}</li>
          <li>{t('docs.l3')}</li>
          <li>{t('docs.l4')}</li>
        </ul>
      </Panel>
    </div>
  )
}
