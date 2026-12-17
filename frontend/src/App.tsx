import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Shell } from './components/layout/Shell'
import { useDocumentLanguage } from './i18n'
import { AIPage } from './pages/AIPage'
import { CamerasPage } from './pages/CamerasPage'
import { CommandCenterPage } from './pages/CommandCenterPage'
import { DocsPage } from './pages/DocsPage'
import { FusionPage } from './pages/FusionPage'
import { IncidentsPage } from './pages/IncidentsPage'
import { RadarPage } from './pages/RadarPage'
import { ReportsPage } from './pages/ReportsPage'
import { SensorsPage } from './pages/SensorsPage'
import { SentinelIdPage } from './pages/SentinelIdPage'
import { SimulationPage } from './pages/SimulationPage'
import { SitePage } from './pages/SitePage'
import { startBackendBridge } from './services/bridge'
import { startSimulationLoop } from './store/useSim'

export default function App() {
  useDocumentLanguage()
  // One simulation loop and one backend bridge for the whole app: every page
  // reads the same store, so all modules stay in step.
  useEffect(() => {
    const stopLoop = startSimulationLoop()
    const stopBridge = startBackendBridge()
    return () => {
      stopLoop()
      stopBridge()
    }
  }, [])

  return (
    <HashRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<CommandCenterPage />} />
          <Route path="/site" element={<SitePage />} />
          <Route path="/radar" element={<RadarPage />} />
          <Route path="/cameras" element={<CamerasPage />} />
          <Route path="/sensors" element={<SensorsPage />} />
          <Route path="/sentinel-id" element={<SentinelIdPage />} />
          <Route path="/ai" element={<AIPage />} />
          <Route path="/fusion" element={<FusionPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/simulation" element={<SimulationPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </HashRouter>
  )
}
