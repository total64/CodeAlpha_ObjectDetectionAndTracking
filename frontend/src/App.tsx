import { useCallback, useEffect, useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { HudLayout } from './layouts/HudLayout'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { DashboardPage } from './pages/DashboardPage'
import { DetectionStudioPage } from './pages/DetectionStudioPage'
import { HistoryPage } from './pages/HistoryPage'
import { ModelsPage } from './pages/ModelsPage'
import { SettingsPage } from './pages/SettingsPage'
import { TrackingAnalysisPage } from './pages/TrackingAnalysisPage'
import {
  extractApiError,
  fetchAnalytics,
  fetchHealth,
  fetchModels,
  fetchSettings,
} from './services/api'
import type {
  AnalyticsResponse,
  AppSettings,
  HealthResponse,
  ModelInfoResponse,
  NavSection,
} from './types/api'

export function App() {
  const [section, setSection] = useState<NavSection>('dashboard')
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null)
  const [modelInfo, setModelInfo] = useState<ModelInfoResponse | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)

  const [selectedStudioJobId, setSelectedStudioJobId] = useState<string | null>(null)
  const [selectedTrackingJobId, setSelectedTrackingJobId] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [globalError, setGlobalError] = useState<string | null>(null)

  const syncAll = useCallback(async () => {
    setSyncing(true)
    try {
      const [h, a, m, s] = await Promise.all([
        fetchHealth(),
        fetchAnalytics(),
        fetchModels(),
        fetchSettings(),
      ])
      setHealth(h)
      setAnalytics(a)
      setModelInfo(m)
      setSettings(s)
      setRefreshTick((t) => t + 1)
      setGlobalError(null)
    } catch (err) {
      setGlobalError(extractApiError(err))
    } finally {
      setSyncing(false)
    }
  }, [])

  useEffect(() => {
    syncAll()
    const timer = window.setInterval(() => {
      fetchHealth().then(setHealth).catch(() => {})
      fetchAnalytics().then(setAnalytics).catch(() => {})
    }, 5000)
    return () => window.clearInterval(timer)
  }, [syncAll])

  // Refresh telemetry shortly after switching sections so just-closed live sessions appear
  useEffect(() => {
    if (section === 'analytics' || section === 'dashboard' || section === 'history') {
      const t = window.setTimeout(() => {
        syncAll()
      }, 300)
      return () => window.clearTimeout(t)
    }
  }, [section, syncAll])

  function handleInspectJob(jobId: string, processingType: string) {
    if (processingType === 'video_tracking' || processingType === 'live_camera_tracking') {
      setSelectedTrackingJobId(jobId)
      setSection('tracking')
    } else {
      setSelectedStudioJobId(jobId)
      setSection('studio')
    }
  }

  return (
    <HudLayout
      activeSection={section}
      onNavigate={setSection}
      onSync={syncAll}
      syncing={syncing}
      backendConnected={Boolean(health?.database_connected)}
    >
      {globalError && (
        <div
          role="alert"
          className="font-hud-mono mb-4 flex items-center gap-2 border border-red-800 bg-red-950/50 px-4 py-2.5 text-xs text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{globalError}</span>
        </div>
      )}

      {section === 'dashboard' && (
        <DashboardPage
          health={health}
          analytics={analytics}
          onNavigate={setSection}
          onSelectJob={handleInspectJob}
        />
      )}

      {section === 'studio' && (
        <DetectionStudioPage
          classes={modelInfo?.classes ?? []}
          settings={settings}
          initialJobId={selectedStudioJobId}
          onJobCompleted={syncAll}
        />
      )}

      {section === 'tracking' && (
        <TrackingAnalysisPage
          classes={modelInfo?.classes ?? []}
          settings={settings}
          initialJobId={selectedTrackingJobId}
          onJobCompleted={syncAll}
        />
      )}

      {section === 'analytics' && <AnalyticsPage refreshTick={refreshTick} />}

      {section === 'models' && (
        <ModelsPage
          modelInfo={modelInfo}
          onModelChanged={(updated) => {
            setModelInfo(updated)
            syncAll()
          }}
        />
      )}

      {section === 'history' && (
        <HistoryPage
          onInspectJob={handleInspectJob}
          onHistoryChanged={syncAll}
          refreshTick={refreshTick}
        />
      )}

      {section === 'settings' && (
        <SettingsPage
          settings={settings}
          onSettingsUpdated={(updated) => {
            setSettings(updated)
            syncAll()
          }}
        />
      )}
    </HudLayout>
  )
}

export default App
