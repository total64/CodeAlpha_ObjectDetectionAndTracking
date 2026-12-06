import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { HudCard } from '../components/HudCard'
import { extractApiError, fetchAnalytics, fetchJobs } from '../services/api'
import type { AnalyticsResponse, JobSummary } from '../types/api'

interface AnalyticsPageProps {
  refreshTick?: number
}

const CHART_COLORS = ['#00d8ff', '#a855f7', '#10b981', '#f59e0b']

export function AnalyticsPage({ refreshTick = 0 }: AnalyticsPageProps) {
  const [days, setDays] = useState<string>('')
  const [jobId, setJobId] = useState<string>('')
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [data, setData] = useState<AnalyticsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchJobs({ status: 'completed' }).then(setJobs).catch(() => {})
  }, [refreshTick])

  useEffect(() => {
    fetchAnalytics({
      days: days ? Number(days) : undefined,
      job_id: jobId || undefined,
    })
      .then((res) => {
        setData(res)
        setError(null)
      })
      .catch((err) => setError(extractApiError(err)))
  }, [days, jobId, refreshTick])

  const queryParams = new URLSearchParams()
  if (days) queryParams.set('days', days)
  if (jobId) queryParams.set('job_id', jobId)
  const qs = queryParams.toString() ? `?${queryParams.toString()}` : ''

  const summary = data?.summary
  const avgInfDisplay =
    summary && summary.avg_inference_ms > 0
      ? `${summary.avg_inference_ms.toFixed(0)} ms`
      : summary && summary.avg_processing_fps > 0
        ? `${(1000 / summary.avg_processing_fps).toFixed(0)} ms`
        : '0 ms'

  const timeline = data?.performance_timeline ?? []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-hud-mono text-sm font-bold tracking-[0.14em] text-white uppercase">
            DETECTION &amp; PERFORMANCE ANALYTICS
          </h1>
          <p className="font-hud-mono text-xs text-[#648797]">
            Real-time class distribution, confidence breakdown, and inference telemetry from SQLite
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter period"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="font-hud-mono rounded-lg border border-[#0e3a4a] bg-[#05111a] px-3 py-2 text-xs text-white"
          >
            <option value="">All Sessions</option>
            <option value="1">Last 24 Hours</option>
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
          </select>

          <select
            aria-label="Filter by job"
            value={jobId}
            onChange={(e) => setJobId(e.target.value)}
            className="font-hud-mono rounded-lg border border-[#0e3a4a] bg-[#05111a] px-3 py-2 text-xs text-white"
          >
            <option value="">All Completed Jobs ({jobs.length})</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.input_filename} ({j.processing_type.replace(/_/g, ' ')} • {j.detection_count}{' '}
                det)
              </option>
            ))}
          </select>

          {jobs.length > 0 && (
            <button
              type="button"
              onClick={() => setJobId(jobId === jobs[0].id ? '' : jobs[0].id)}
              className={`font-hud-mono rounded-lg border px-3 py-2 text-xs transition ${
                jobId === jobs[0].id
                  ? 'border-[#00d8ff] bg-[#00d8ff]/15 text-[#00d8ff]'
                  : 'border-[#0e3a4a] bg-[#05111a] text-[#cde8f2] hover:border-[#00d8ff]'
              }`}
            >
              {jobId === jobs[0].id ? 'Show All Jobs' : 'Latest Job Only'}
            </button>
          )}

          <a
            href={`/api/v1/exports/analytics/csv${qs}`}
            download
            className="font-hud-mono inline-flex items-center gap-1.5 rounded-lg bg-[#00c8e8] px-3.5 py-2 text-xs font-bold text-[#02080f] transition hover:bg-[#22d3ee]"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV Report
          </a>

          <a
            href={`/api/v1/exports/analytics${qs}`}
            download
            className="font-hud-mono inline-flex items-center gap-1.5 rounded-lg border border-[#0e3a4a] bg-[#05111a] px-3 py-2 text-xs text-[#cde8f2] hover:border-[#00d8ff]"
          >
            JSON
          </a>
        </div>
      </div>

      {error && <p className="font-hud-mono text-xs text-red-400">{error}</p>}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <HudCard
          title="TOTAL DETECTIONS"
          rightTag={
            <span className="font-hud-mono text-[11px] text-emerald-400">
              {summary?.total_sources_processed ?? 0} jobs
            </span>
          }
        >
          <div className="font-hud-mono text-3xl font-bold text-[#00d8ff]">
            {(summary?.total_objects_detected ?? 0).toLocaleString()}
          </div>
        </HudCard>

        <HudCard
          title="UNIQUE TRACK IDS"
          rightTag={<span className="font-hud-mono text-[11px] text-[#3b82f6]">ByteTrack</span>}
        >
          <div className="font-hud-mono text-3xl font-bold text-purple-400">
            {(summary?.total_unique_tracked_objects ?? 0).toLocaleString()}
          </div>
        </HudCard>

        <HudCard
          title="AVG. INFERENCE"
          rightTag={<span className="font-hud-mono text-[11px] text-emerald-400">CPU</span>}
        >
          <div className="font-hud-mono text-3xl font-bold text-white">{avgInfDisplay}</div>
        </HudCard>

        <HudCard
          title="PROCESSING FPS"
          rightTag={<span className="font-hud-mono text-[11px] text-purple-400">Real Avg</span>}
        >
          <div className="font-hud-mono text-3xl font-bold text-emerald-400">
            {(summary?.avg_processing_fps ?? 0).toFixed(1)}
          </div>
        </HudCard>
      </div>

      {!data || summary?.total_sources_processed === 0 ? (
        <HudCard title="VISUAL ANALYTICS">
          <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-10 text-center text-xs text-[#648797]">
            NO COMPLETED JOBS FOR THE SELECTED FILTER. PROCESS AN IMAGE, VIDEO, OR RECORDED WEBCAM
            SESSION TO POPULATE CHARTS.
          </div>
        </HudCard>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Bar Chart: DETECTIONS BY OBJECT CLASS */}
            <HudCard
              title="DETECTIONS BY OBJECT CLASS"
              rightTag={
                <span className="font-hud-mono text-[11px] text-[#00d8ff]">SQLite Live</span>
              }
            >
              {data.class_distribution.length === 0 ? (
                <div className="font-hud-mono flex h-72 items-center justify-center text-xs text-[#648797]">
                  0 OBJECTS DETECTED IN SELECTED JOBS.
                </div>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.class_distribution}>
                      <defs>
                        <linearGradient id="cyanBar" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#22d3ee" />
                          <stop offset="100%" stopColor="#2563eb" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="#0e3a4a" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="class_name" stroke="#7aa2b4" tick={{ fontSize: 11 }} />
                      <YAxis stroke="#7aa2b4" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#05111a',
                          borderColor: '#0e3a4a',
                          color: '#fff',
                        }}
                      />
                      <Bar dataKey="count" name="Detections" fill="url(#cyanBar)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </HudCard>

            {/* Doughnut Chart: CONFIDENCE DISTRIBUTION */}
            <HudCard title="OBJECT CONFIDENCE DISTRIBUTION">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.confidence_distribution}
                      dataKey="count"
                      nameKey="bucket"
                      innerRadius={62}
                      outerRadius={96}
                      paddingAngle={3}
                    >
                      {data.confidence_distribution.map((_entry, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#05111a',
                        borderColor: '#0e3a4a',
                        color: '#fff',
                      }}
                    />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </HudCard>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Area Chart: FPS & INFERENCE LATENCY TREND */}
            <HudCard title="FPS & INFERENCE LATENCY TREND">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline}>
                    <defs>
                      <linearGradient id="cyanArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00d8ff" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#00d8ff" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#0e3a4a" strokeDasharray="3 3" />
                    <XAxis dataKey="label" stroke="#7aa2b4" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#7aa2b4" tick={{ fontSize: 11 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#05111a',
                        borderColor: '#0e3a4a',
                        color: '#fff',
                      }}
                    />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="processing_fps"
                      name="Processing FPS"
                      stroke="#00d8ff"
                      fill="url(#cyanArea)"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="inference_ms"
                      name="Inference (ms)"
                      stroke="#a855f7"
                      fillOpacity={0}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </HudCard>

            {/* Line Chart: DETECTION & TRACKING ACTIVITY */}
            <HudCard title="DETECTION & TRACKING ACTIVITY">
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={
                      timeline.length > 1
                        ? timeline.map((p) => ({
                            x: p.label,
                            detections: p.detections,
                            tracked_objects: p.tracked_objects,
                          }))
                        : data.trends_over_time.map((d) => ({
                            x: d.date,
                            detections: d.detections,
                            tracked_objects: d.tracked_objects,
                          }))
                    }
                  >
                    <CartesianGrid stroke="#0e3a4a" strokeDasharray="3 3" />
                    <XAxis dataKey="x" stroke="#7aa2b4" tick={{ fontSize: 11 }} />
                    <YAxis stroke="#7aa2b4" tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#05111a',
                        borderColor: '#0e3a4a',
                        color: '#fff',
                      }}
                    />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="detections"
                      name="Detections"
                      stroke="#00d8ff"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="tracked_objects"
                      name="Unique Tracks"
                      stroke="#10b981"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </HudCard>
          </div>

          {data.video_summaries.length > 0 && (
            <HudCard title="COMPLETED JOBS & SESSION BREAKDOWN">
              <div className="overflow-x-auto">
                <table className="font-hud-mono w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#0e3a4a] text-[10px] text-[#2e8ba6] uppercase">
                      <th className="py-2 pr-3">Session / File</th>
                      <th className="py-2 pr-3">Mode</th>
                      <th className="py-2 pr-3">Frames</th>
                      <th className="py-2 pr-3">Duration</th>
                      <th className="py-2 pr-3">FPS</th>
                      <th className="py-2 pr-3">Detections</th>
                      <th className="py-2 pr-3">Unique Tracks</th>
                      <th className="py-2">Classes Found</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0e3a4a]/40">
                    {data.video_summaries.map((v) => {
                      const clsText = Object.entries(v.class_counts ?? {})
                        .map(([k, cnt]) => `${k}: ${cnt}`)
                        .join(', ')
                      return (
                        <tr key={v.job_id} className="hover:bg-[#081a26]">
                          <td className="py-2 pr-3 text-white">{v.filename}</td>
                          <td className="py-2 pr-3 text-[#9cb7c4] uppercase">
                            {v.processing_type.replace(/_/g, ' ')}
                          </td>
                          <td className="py-2 pr-3 text-white">{v.frames}</td>
                          <td className="py-2 pr-3 text-white">{v.duration_seconds.toFixed(2)}s</td>
                          <td className="py-2 pr-3 text-[#00d8ff]">
                            {v.processing_fps.toFixed(1)}
                          </td>
                          <td className="py-2 pr-3 text-white">{v.detection_count}</td>
                          <td className="py-2 pr-3 text-[#22d3ee]">{v.unique_tracked_count}</td>
                          <td className="max-w-[260px] truncate py-2 text-[#9cb7c4]">
                            {clsText || '--'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </HudCard>
          )}
        </>
      )}
    </div>
  )
}
