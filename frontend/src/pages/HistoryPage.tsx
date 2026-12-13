import { useCallback, useEffect, useState } from 'react'
import { Download, Eye, Search, Trash2 } from 'lucide-react'
import { HudCard } from '../components/HudCard'
import { deleteJob, extractApiError, fetchJobs, getExportUrl } from '../services/api'
import type { JobSummary } from '../types/api'

interface HistoryPageProps {
  onInspectJob: (jobId: string, processingType: string) => void
  onHistoryChanged: () => void
  refreshTick?: number
}

export function HistoryPage({
  onInspectJob,
  onHistoryChanged,
  refreshTick = 0,
}: HistoryPageProps) {
  const [jobs, setJobs] = useState<JobSummary[]>([])
  const [search, setSearch] = useState('')
  const [mediaType, setMediaType] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadJobs = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchJobs({
        search: search || undefined,
        media_type: mediaType || undefined,
        status: statusFilter || undefined,
      })
      setJobs(data)
      setError(null)
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setLoading(false)
    }
  }, [search, mediaType, statusFilter])

  useEffect(() => {
    loadJobs()
  }, [loadJobs, refreshTick])

  async function handleDelete(jobId: string) {
    try {
      await deleteJob(jobId)
      setJobs((prev) => prev.filter((j) => j.id !== jobId))
      onHistoryChanged()
    } catch (err) {
      setError(extractApiError(err))
    }
  }

  return (
    <div className="space-y-5">
      <HudCard title="PROCESSING HISTORY & OUTPUT MANAGEMENT" subtitle="PERSISTENT SQLITE LEDGER">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#648797]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by filename..."
              className="font-hud-mono w-full border border-[#0e3a4a] bg-[#02070d] py-1.5 pr-3 pl-8 text-xs text-white placeholder-[#648797] focus:border-[#00d8ff] focus:outline-none"
            />
          </div>

          <select
            value={mediaType}
            onChange={(e) => setMediaType(e.target.value)}
            aria-label="Filter by media type"
            className="font-hud-mono border border-[#0e3a4a] bg-[#02070d] px-3 py-1.5 text-xs text-white"
          >
            <option value="">All Media</option>
            <option value="image">Images</option>
            <option value="video">Videos</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="font-hud-mono border border-[#0e3a4a] bg-[#02070d] px-3 py-1.5 text-xs text-white"
          >
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {error && <p className="font-hud-mono mb-3 text-xs text-red-400">{error}</p>}

        {loading ? (
          <div className="font-hud-mono p-6 text-center text-xs text-[#648797]">
            LOADING HISTORY...
          </div>
        ) : jobs.length === 0 ? (
          <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-8 text-center text-xs text-[#648797]">
            NO PROCESSING RECORDS MATCH THE CURRENT FILTER.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="font-hud-mono w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#0e3a4a] text-[10px] tracking-[0.12em] text-[#2e8ba6] uppercase">
                  <th className="py-2 pr-3">Filename</th>
                  <th className="py-2 pr-3">Mode</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Detections</th>
                  <th className="py-2 pr-3">Tracks</th>
                  <th className="py-2 pr-3">Outputs</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0e3a4a]/40">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-[#081a26]">
                    <td className="max-w-[200px] truncate py-2.5 pr-3 text-white">
                      {job.input_filename}
                    </td>
                    <td className="py-2.5 pr-3 text-[#9cb7c4] uppercase">
                      {job.processing_type.replace('_', ' ')}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                          job.status === 'completed'
                            ? 'bg-[#00d8ff]/15 text-[#00d8ff]'
                            : job.status === 'failed'
                              ? 'bg-red-950/60 text-red-400'
                              : 'bg-amber-950/60 text-amber-300'
                        }`}
                      >
                        {job.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-white">
                      {job.duration_seconds !== null ? `${job.duration_seconds.toFixed(2)}s` : '--'}
                    </td>
                    <td className="py-2.5 pr-3 text-white">{job.detection_count}</td>
                    <td className="py-2.5 pr-3 text-[#22d3ee]">{job.unique_tracked_count}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-1.5">
                        {job.has_output_media && (
                          <a
                            href={getExportUrl(job.id, 'media')}
                            download
                            title="Download annotated media"
                            className="rounded border border-[#0e3a4a] px-1.5 py-0.5 text-[10px] text-[#00d8ff] hover:border-[#00d8ff]"
                          >
                            <Download className="inline h-3 w-3" /> MEDIA
                          </a>
                        )}
                        {job.has_output_json && (
                          <a
                            href={getExportUrl(job.id, 'json')}
                            download
                            className="rounded border border-[#0e3a4a] px-1.5 py-0.5 text-[10px] text-[#cde8f2] hover:border-[#00d8ff]"
                          >
                            JSON
                          </a>
                        )}
                        {job.has_output_csv && (
                          <a
                            href={getExportUrl(job.id, 'csv')}
                            download
                            className="rounded border border-[#0e3a4a] px-1.5 py-0.5 text-[10px] text-[#cde8f2] hover:border-[#00d8ff]"
                          >
                            CSV
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onInspectJob(job.id, job.processing_type)}
                          className="inline-flex items-center gap-1 text-[#00d8ff] hover:underline"
                        >
                          <Eye className="h-3.5 w-3.5" /> OPEN
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(job.id)}
                          aria-label={`Delete job ${job.input_filename}`}
                          className="text-red-400 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </HudCard>
    </div>
  )
}
