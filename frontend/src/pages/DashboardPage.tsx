import { ChevronRight, Terminal } from 'lucide-react'
import { HudCard } from '../components/HudCard'
import { RadarMonitor } from '../components/RadarMonitor'
import type { AnalyticsResponse, HealthResponse, NavSection } from '../types/api'

interface DashboardPageProps {
  health: HealthResponse | null
  analytics: AnalyticsResponse | null
  onNavigate: (section: NavSection) => void
  onSelectJob: (jobId: string, processingType: string) => void
}

function ProgressBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#0b2330]">
      <div
        className="h-full rounded-full bg-[#00d8ff] transition-all duration-300"
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}

export function DashboardPage({
  health,
  analytics,
  onNavigate,
  onSelectJob,
}: DashboardPageProps) {
  const summary = analytics?.summary
  const avgFps = summary?.avg_processing_fps ?? 0
  const avgDurationMs =
    summary && summary.avg_duration_seconds > 0
      ? `~${Math.round(summary.avg_duration_seconds * 1000)}ms`
      : 'READY'

  const cpuPct = health?.resources.cpu_percent ?? 0
  const memUsed = health?.resources.memory_used_gb ?? 0
  const memTotal = health?.resources.memory_total_gb ?? 16
  const memPct = health?.resources.memory_percent ?? 0
  const diskFree = health?.resources.disk_free_gb ?? 0
  const diskUsedPct = health?.resources.disk_percent ?? 0
  const modelLoaded = health?.model.loaded ?? false
  const activeLiveSessions = health?.active_live_sessions ?? 0
  const activeJobs = (summary?.active_jobs ?? 0) + activeLiveSessions

  const monitorPill =
    activeLiveSessions > 0
      ? `LIVE CAMERA STREAM ACTIVE (${activeLiveSessions})...`
      : activeJobs > 0
        ? `PROCESSING ${activeJobs} ACTIVE JOB${activeJobs > 1 ? 'S' : ''}...`
        : summary && summary.total_sources_processed > 0
          ? `${summary.total_sources_processed} SOURCES ANALYZED • READY`
          : 'AWAITING SOURCE INPUT...'

  return (
    <div className="space-y-5">
      {/* Primary HUD Grid faithfully matching the Gemini Canvas Dashboard */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Telemetry + Resources + Uplink */}
        <div className="space-y-5 lg:col-span-5">
          {/* TELEMETRY // DETECTION CORE */}
          <HudCard
            title="TELEMETRY"
            subtitle="DETECTION CORE"
            rightTag={
              <span className="font-hud-mono text-xs font-semibold text-[#00d8ff]">
                {avgDurationMs}
              </span>
            }
          >
            <div className="mb-4 flex items-baseline justify-between border-b border-[#0e3a4a]/60 pb-3">
              <span className="font-hud-mono text-xs tracking-[0.14em] text-[#2e8ba6] uppercase">
                AVG FRAME RATE
              </span>
              <span className="font-hud-mono text-2xl font-bold tracking-tight text-white">
                {avgFps.toFixed(1)} <span className="text-sm text-[#00d8ff]">FPS</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="border border-[#0e3a4a] bg-[#030b12] p-3">
                <div className="font-hud-mono text-[10px] tracking-[0.14em] text-[#2e8ba6] uppercase">
                  OBJECTS
                </div>
                <div className="font-hud-mono mt-1 text-xl font-bold text-[#00d8ff]">
                  {(summary?.total_objects_detected ?? 0).toLocaleString()}
                </div>
                <div className="font-hud-mono mt-0.5 text-[10px] text-[#648797]">
                  {summary?.total_images_processed ?? 0} IMG &bull;{' '}
                  {summary?.total_videos_processed ?? 0} VID
                </div>
              </div>

              <div className="border border-[#0e3a4a] bg-[#030b12] p-3">
                <div className="font-hud-mono text-[10px] tracking-[0.14em] text-[#2e8ba6] uppercase">
                  TRACKS
                </div>
                <div className="font-hud-mono mt-1 text-xl font-bold text-[#00d8ff]">
                  {(summary?.total_unique_tracked_objects ?? 0).toLocaleString()}
                </div>
                <div className="font-hud-mono mt-0.5 text-[10px] text-[#648797]">
                  UNIQUE BYTETRACK IDS
                </div>
              </div>
            </div>
          </HudCard>

          {/* SYSTEM // RESOURCES */}
          <HudCard
            title="SYSTEM RESOURCES"
            rightTag={
              <span className="font-hud-mono text-[11px] tracking-[0.12em] text-[#2e8ba6] uppercase">
                RT-MONITOR
              </span>
            }
          >
            <div className="space-y-4">
              <div>
                <div className="font-hud-mono mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#cde8f2]">Inference Load (CPU)</span>
                  <span className="font-semibold text-[#00d8ff]">{cpuPct.toFixed(1)}%</span>
                </div>
                <ProgressBar percent={cpuPct} />
              </div>

              <div>
                <div className="font-hud-mono mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#cde8f2]">System Memory</span>
                  <span className="font-semibold text-[#00d8ff]">
                    {memUsed.toFixed(1)} / {memTotal.toFixed(1)} GB
                  </span>
                </div>
                <ProgressBar percent={memPct} />
              </div>

              <div>
                <div className="font-hud-mono mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#cde8f2]">Disk Usage ({diskFree.toFixed(1)} GB Free)</span>
                  <span className="font-semibold text-[#00d8ff]">{diskUsedPct.toFixed(1)}%</span>
                </div>
                <ProgressBar percent={diskUsedPct} />
              </div>
            </div>
          </HudCard>

          {/* UPLINK / QUICK ACTIONS */}
          <HudCard title="UPLINK">
            <div className="border border-dashed border-[#0e3a4a] bg-[#030b12] p-4 text-center">
              <div className="font-hud-mono text-3xl font-bold text-white">
                {summary?.total_sources_processed ?? 0}
              </div>
              <div className="font-hud-mono mt-1 text-[11px] tracking-[0.16em] text-[#2e8ba6] uppercase">
                SOURCES PROCESSED
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onNavigate('studio')}
                className="font-hud-mono flex w-full items-center justify-center gap-1.5 border border-[#00d8ff] bg-[#00d8ff]/15 px-4 py-2.5 text-xs font-semibold tracking-[0.14em] text-[#00d8ff] uppercase transition hover:bg-[#00d8ff]/25"
              >
                LAUNCH STUDIO <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tracking')}
                className="font-hud-mono flex w-full items-center justify-center gap-1.5 border border-[#0e3a4a] bg-[#041019] px-4 py-2.5 text-xs font-semibold tracking-[0.14em] text-[#cde8f2] uppercase transition hover:border-[#00d8ff] hover:text-[#00d8ff]"
              >
                TRACKING LAB <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </HudCard>
        </div>

        {/* Center/Right Column: Live Monitor + Engine + RT-Log + CLI */}
        <div className="space-y-5 lg:col-span-7">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* PERIMETER // LIVE MONITOR */}
            <HudCard
              title="PERIMETER LIVE MONITOR"
              rightTag={
                <span className="font-hud-mono inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-[#00d8ff] uppercase">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      modelLoaded ? 'bg-[#00d8ff]' : 'bg-amber-400'
                    }`}
                  />
                  {modelLoaded ? 'ACTIVE' : 'DEGRADED'}
                </span>
              }
            >
              <RadarMonitor
                active={modelLoaded}
                statusLabel={monitorPill}
                activeJobsCount={activeJobs}
              />
            </HudCard>

            {/* SYSTEM // ENGINE */}
            <div className="flex flex-col gap-5">
              <HudCard
                title="SYSTEM ENGINE"
                rightTag={
                  <span className="font-hud-mono text-[11px] font-semibold tracking-[0.14em] text-[#00d8ff] uppercase">
                    {(health?.model.name ?? 'YOLO26N').replace('.pt', '').toUpperCase()}
                  </span>
                }
              >
                <div className="space-y-4">
                  <div>
                    <div className="font-hud-mono mb-1.5 flex items-center justify-between text-xs">
                      <span className="tracking-[0.12em] text-[#2e8ba6] uppercase">DETECTOR</span>
                      <span className="font-semibold text-[#00d8ff]">
                        {modelLoaded ? '100% READY' : 'NOT LOADED'}
                      </span>
                    </div>
                    <ProgressBar percent={modelLoaded ? 100 : 0} />
                  </div>

                  <div>
                    <div className="font-hud-mono mb-1.5 flex items-center justify-between text-xs">
                      <span className="tracking-[0.12em] text-[#2e8ba6] uppercase">
                        TRACKER (BYTETRACK)
                      </span>
                      <span className="font-semibold text-[#00d8ff]">
                        {modelLoaded ? '100% READY' : 'STANDBY'}
                      </span>
                    </div>
                    <ProgressBar percent={modelLoaded ? 100 : 0} />
                  </div>

                  <div className="font-hud-mono flex items-center justify-between border-t border-[#0e3a4a]/60 pt-3 text-[11px] text-[#648797]">
                    <span>DEVICE: {(health?.inference_device ?? 'CPU').toUpperCase()}</span>
                    <span>DB: {health?.database_connected ? 'SQLITE OK' : 'ERROR'}</span>
                  </div>
                </div>
              </HudCard>

              {/* SYSTEM // CLI */}
              <HudCard
                title="SYSTEM CLI"
                rightTag={
                  <span className="font-hud-mono text-[11px] tracking-[0.12em] text-[#2e8ba6] uppercase">
                    ROOT@VISION
                  </span>
                }
              >
                <div className="font-hud-mono flex items-center gap-2 border border-[#0e3a4a] bg-[#02070d] px-3 py-2.5 text-xs text-[#22d3ee]">
                  <Terminal className="h-3.5 w-3.5 shrink-0 text-[#00d8ff]" />
                  <span className="truncate">python -m src.main</span>
                </div>
                <p className="font-hud-mono mt-2 text-[10px] tracking-[0.08em] text-[#648797]">
                  LOCAL OFFLINE PIPELINE &bull; IMAGE, VIDEO &amp; LIVE WEBCAM
                </p>
              </HudCard>
            </div>
          </div>

          {/* SYSTEM // LOGS (RT-LOG) */}
          <HudCard
            title="SYSTEM LOGS"
            rightTag={
              <span className="font-hud-mono text-[11px] text-[#2e8ba6]">
                RT-LOG &bull; {health?.logs.length ?? 0}
              </span>
            }
          >
            <div className="font-hud-mono max-h-48 space-y-1.5 overflow-y-auto border border-[#0e3a4a]/70 bg-[#02070d] p-3 text-xs">
              {!health || health.logs.length === 0 ? (
                <div className="text-[#648797]">[SYSTEM] Waiting for backend telemetry...</div>
              ) : (
                health.logs.map((entry, idx) => (
                  <div key={idx} className="flex items-start gap-2 leading-relaxed">
                    <span className="shrink-0 text-[#2e8ba6]">[{entry.timestamp}]</span>
                    <span
                      className={
                        entry.level === 'ERROR' ? 'text-red-400' : 'text-[#cde8f2]'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </HudCard>

          {/* RECENT ACTIVITY */}
          <HudCard
            title="RECENT ACTIVITY"
            rightTag={
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="font-hud-mono text-[11px] tracking-[0.1em] text-[#00d8ff] uppercase hover:underline"
              >
                VIEW ALL &gt;
              </button>
            }
          >
            {!analytics || analytics.recent_activity.length === 0 ? (
              <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-5 text-center text-xs text-[#648797]">
                NO JOBS RECORDED YET. LAUNCH DETECTION STUDIO OR TRACKING LAB TO ANALYZE MEDIA.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="font-hud-mono w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#0e3a4a] text-[10px] tracking-[0.12em] text-[#2e8ba6] uppercase">
                      <th className="py-2 pr-3">File</th>
                      <th className="py-2 pr-3">Mode</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Detections</th>
                      <th className="py-2 pr-3">Tracks</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0e3a4a]/40">
                    {analytics.recent_activity.map((item) => (
                      <tr key={item.id} className="hover:bg-[#081a26]">
                        <td className="max-w-[180px] truncate py-2 pr-3 text-white">
                          {item.input_filename}
                        </td>
                        <td className="py-2 pr-3 text-[#9cb7c4] uppercase">
                          {item.processing_type.replace('_', ' ')}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                              item.status === 'completed'
                                ? 'bg-[#00d8ff]/15 text-[#00d8ff]'
                                : item.status === 'failed'
                                  ? 'bg-red-950/60 text-red-400'
                                  : 'bg-amber-950/60 text-amber-300'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-white">{item.detection_count}</td>
                        <td className="py-2 pr-3 text-[#22d3ee]">{item.unique_tracked_count}</td>
                        <td className="py-2">
                          <button
                            type="button"
                            onClick={() => onSelectJob(item.id, item.processing_type)}
                            className="text-[#00d8ff] hover:underline"
                          >
                            INSPECT
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </HudCard>
        </div>
      </div>
    </div>
  )
}
