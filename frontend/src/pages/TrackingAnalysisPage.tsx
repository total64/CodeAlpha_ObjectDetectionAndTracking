import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Info,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from 'lucide-react'
import { ClassSelector } from '../components/ClassSelector'
import { HudCard } from '../components/HudCard'
import { LiveCameraCanvas } from '../components/LiveCameraCanvas'
import { MediaUploadZone } from '../components/MediaUploadZone'
import { VideoFramePlayer } from '../components/VideoFramePlayer'
import { useLiveCamera } from '../hooks/useLiveCamera'
import {
  cancelJob,
  extractApiError,
  fetchJobDetail,
  fetchJobs,
  getExportUrl,
  runImageDetection,
  runVideoTracking,
} from '../services/api'
import type { AppSettings, ClassItem, JobDetail, JobSummary } from '../types/api'

interface TrackingAnalysisPageProps {
  classes: ClassItem[]
  settings: AppSettings | null
  initialJobId: string | null
  onJobCompleted: () => void
}

const TRACK_DOT_COLORS = [
  'bg-cyan-400',
  'bg-emerald-400',
  'bg-amber-400',
  'bg-rose-400',
  'bg-indigo-400',
]

export function TrackingAnalysisPage({
  classes,
  settings,
  initialJobId,
  onJobCompleted,
}: TrackingAnalysisPageProps) {
  const [sourceMode, setSourceMode] = useState<'video' | 'image' | 'webcam'>('video')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [recentTrackingJobs, setRecentTrackingJobs] = useState<JobSummary[]>([])
  const [activeJob, setActiveJob] = useState<JobDetail | null>(null)

  const [conf, setConf] = useState<number>(settings?.default_confidence ?? 0.25)
  const [imgsz, setImgsz] = useState<number>(settings?.default_image_size ?? 640)
  const [trackBuffer, setTrackBuffer] = useState<number>(settings?.default_track_buffer ?? 30)
  const [matchThresh, setMatchThresh] = useState<number>(settings?.default_match_thresh ?? 0.8)
  const [selectedClasses, setSelectedClasses] = useState<number[]>([])
  const [showBoxes, setShowBoxes] = useState(settings?.show_boxes ?? true)
  const [showLabels, setShowLabels] = useState(settings?.show_labels ?? true)
  const [showIds, setShowIds] = useState(true)
  const [showTrails, setShowTrails] = useState(settings?.show_trails ?? true)
  const [outputFormat, setOutputFormat] = useState<'mp4' | 'avi'>(
    settings?.output_video_format ?? 'mp4'
  )

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadSavedTrackingJobs = () => {
    fetchJobs({ status: 'completed' })
      .then((list) =>
        setRecentTrackingJobs(
          list.filter(
            (j) =>
              j.processing_type === 'video_tracking' ||
              j.processing_type === 'live_camera_tracking' ||
              j.processing_type === 'image_detection'
          )
        )
      )
      .catch(() => {})
  }

  const live = useLiveCamera(
    {
      mode: 'tracking',
      conf,
      imgsz: Math.min(640, imgsz),
      classes: selectedClasses,
      trackBuffer,
      matchThresh,
      showBoxes,
      showLabels,
      showIds,
      showTrails,
    },
    () => {
      onJobCompleted()
      loadSavedTrackingJobs()
    }
  )

  useEffect(() => {
    loadSavedTrackingJobs()
  }, [])

  useEffect(() => {
    if (!initialJobId) return
    fetchJobDetail(initialJobId)
      .then((detail) => {
        setActiveJob(detail)
        setSourceMode(detail.media_type === 'image' ? 'image' : 'video')
      })
      .catch((err) => setError(extractApiError(err)))
  }, [initialJobId])

  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'processing')) {
      return
    }
    const timer = window.setInterval(async () => {
      try {
        const updated = await fetchJobDetail(activeJob.id)
        setActiveJob(updated)
        if (updated.status === 'completed') {
          onJobCompleted()
          loadSavedTrackingJobs()
        }
      } catch (err) {
        setError(extractApiError(err))
      }
    }, 800)
    return () => window.clearInterval(timer)
  }, [activeJob, onJobCompleted])

  async function handleRunVideoTracking() {
    if (!videoFile) {
      setError('Please upload a prerecorded video (MP4, AVI, or MOV) to track.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('file', videoFile)
      fd.append('conf', String(conf))
      fd.append('imgsz', String(imgsz))
      if (selectedClasses.length > 0) {
        fd.append('classes', selectedClasses.join(','))
      }
      fd.append('tracker', 'bytetrack')
      fd.append('track_buffer', String(trackBuffer))
      fd.append('match_thresh', String(matchThresh))
      fd.append('track_high_thresh', String(conf))
      fd.append('show_boxes', String(showBoxes))
      fd.append('show_labels', String(showLabels))
      fd.append('show_ids', String(showIds))
      fd.append('show_trails', String(showTrails))
      fd.append('output_format', outputFormat)
      fd.append('save_output', 'true')

      const queued = await runVideoTracking(fd)
      const detail = await fetchJobDetail(queued.id)
      setActiveJob(detail)
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRunImageAnalysis() {
    if (!imageFile) {
      setError('Please upload an image (JPG, JPEG, PNG, or BMP) to analyze.')
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('file', imageFile)
      fd.append('conf', String(conf))
      fd.append('imgsz', String(imgsz))
      if (selectedClasses.length > 0) {
        fd.append('classes', selectedClasses.join(','))
      }
      fd.append('show_boxes', String(showBoxes))
      fd.append('show_labels', String(showLabels))
      fd.append('save_output', 'true')

      const detail = await runImageDetection(fd)
      setActiveJob(detail)
      onJobCompleted()
      loadSavedTrackingJobs()
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancel() {
    if (!activeJob) return
    try {
      await cancelJob(activeJob.id)
      const updated = await fetchJobDetail(activeJob.id)
      setActiveJob(updated)
    } catch (err) {
      setError(extractApiError(err))
    }
  }

  const isRunning = activeJob?.status === 'queued' || activeJob?.status === 'processing'
  const isWebcamActive = live.cameraStatus === 'ready' || live.cameraStatus === 'paused'

  const displayedTracks =
    sourceMode === 'webcam'
      ? live.latestResult?.tracks ?? []
      : activeJob?.media_type === 'video'
        ? activeJob.tracks
        : []

  const imageDetections =
    sourceMode === 'image' && activeJob?.media_type === 'image' ? activeJob.detections : []

  const activeTracksCount =
    sourceMode === 'webcam'
      ? live.latestResult?.active_tracks ?? 0
      : sourceMode === 'image'
        ? imageDetections.length
        : activeJob?.summary.active_tracks ?? 0

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Center-Left: MULTI-OBJECT TRACKING & TRAILS */}
        <div className="space-y-5 lg:col-span-8">
          <HudCard
            title="MULTI-OBJECT TRACKING & TRAILS"
            rightTag={
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded border border-[#0e3a4a] bg-[#02070d] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('video')
                      setError(null)
                    }}
                    className={`font-hud-mono rounded px-2.5 py-1 text-[10px] uppercase ${
                      sourceMode === 'video' ? 'bg-blue-600 text-white' : 'text-[#8bb1c2]'
                    }`}
                  >
                    Video Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('image')
                      setError(null)
                    }}
                    className={`font-hud-mono rounded px-2.5 py-1 text-[10px] uppercase ${
                      sourceMode === 'image' ? 'bg-blue-600 text-white' : 'text-[#8bb1c2]'
                    }`}
                  >
                    Image
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('webcam')
                      setError(null)
                    }}
                    className={`font-hud-mono rounded px-2.5 py-1 text-[10px] uppercase ${
                      sourceMode === 'webcam' ? 'bg-blue-600 text-white' : 'text-[#8bb1c2]'
                    }`}
                  >
                    Live Camera
                  </button>
                </div>

                <span className="font-hud-mono rounded border border-[#0e3a4a] bg-[#030b12] px-2.5 py-1 text-[11px] text-[#00d8ff]">
                  {sourceMode === 'image' ? 'Detected Objects' : 'Active Tracks'}: {activeTracksCount}
                </span>

                {sourceMode === 'webcam' && isWebcamActive && (
                  <button
                    type="button"
                    onClick={live.resetTrackIds}
                    className="font-hud-mono inline-flex items-center gap-1 rounded border border-[#0e3a4a] bg-[#030b12] px-2.5 py-1 text-[11px] text-white hover:border-[#00d8ff]"
                  >
                    <RotateCcw className="h-3 w-3" /> Reset IDs
                  </button>
                )}
              </div>
            }
          >
            {sourceMode === 'webcam' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border border-[#0e3a4a] bg-[#030b12] p-2.5">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Tracking camera device"
                      value={live.selectedDeviceId}
                      onChange={(e) => live.setSelectedDeviceId(e.target.value)}
                      className="font-hud-mono border border-[#0e3a4a] bg-[#02070d] px-2.5 py-1 text-xs text-white"
                    >
                      {live.devices.length === 0 ? (
                        <option value="">Default Camera</option>
                      ) : (
                        live.devices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </option>
                        ))
                      )}
                    </select>
                    <span className="font-hud-mono text-[10px] text-[#648797] uppercase">
                      PERMISSION: {live.permission}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isWebcamActive ? (
                      <button
                        type="button"
                        onClick={() => live.startCamera()}
                        className="font-hud-mono inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Camera className="h-3.5 w-3.5" /> Start Live Tracking
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => live.toggleRecording(!live.recordingActive, outputFormat)}
                          className={`font-hud-mono inline-flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px] font-bold uppercase ${
                            live.recordingActive
                              ? 'bg-red-600 text-white'
                              : 'border border-[#0e3a4a] text-[#22d3ee]'
                          }`}
                        >
                          <Video className="h-3.5 w-3.5" />
                          {live.recordingActive ? `REC (${live.recordedFrames}f)` : 'Record'}
                        </button>
                        <button
                          type="button"
                          onClick={live.togglePause}
                          className="font-hud-mono inline-flex items-center gap-1 rounded border border-[#0e3a4a] px-2.5 py-1.5 text-xs text-white"
                        >
                          {live.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                          {live.paused ? 'Resume' : 'Pause'}
                        </button>
                        <button
                          type="button"
                          onClick={() => live.saveAndStopSession()}
                          className="font-hud-mono inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
                        >
                          <Square className="h-3.5 w-3.5" /> Stop
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {live.error && (
                  <div
                    role="alert"
                    className="font-hud-mono flex items-center justify-between border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300"
                  >
                    <span>{live.error}</span>
                    <button
                      type="button"
                      onClick={() => live.startCamera()}
                      className="rounded border border-red-500 px-2 py-0.5 text-[10px] text-white"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <LiveCameraCanvas
                  videoRef={live.videoRef}
                  canvasRef={live.overlayCanvasRef}
                  result={live.latestResult}
                  showBoxes={showBoxes}
                  showLabels={showLabels}
                  showIds={showIds}
                  showTrails={showTrails}
                  active={isWebcamActive}
                  placeholderText="START LIVE TRACKING TO STREAM WEBCAM VIDEO THROUGH BYTETRACK WITH PERSISTENT IDS AND MOTION TRAILS."
                />

                <div className="font-hud-mono flex flex-wrap gap-5 text-xs text-[#9cb7c4]">
                  <span>
                    UNIQUE IDS:{' '}
                    <strong className="text-[#00d8ff]">
                      {live.latestResult?.unique_tracked_count ?? 0}
                    </strong>
                  </span>
                  <span>
                    FPS:{' '}
                    <strong className="text-white">
                      {(live.latestResult?.processing_fps ?? 0).toFixed(1)}
                    </strong>
                  </span>
                  <span>
                    INFERENCE:{' '}
                    <strong className="text-white">
                      {(live.latestResult?.inference_time_ms ?? 0).toFixed(1)} ms
                    </strong>
                  </span>
                </div>

                {live.savedSummary && (
                  <div className="font-hud-mono flex flex-wrap items-center justify-between gap-2 border border-[#00d8ff]/40 bg-[#04141f] p-3 text-xs">
                    <span className="flex items-center gap-1.5 text-[#00d8ff]">
                      <CheckCircle2 className="h-4 w-4" /> SAVED LIVE TRACKING SESSION
                    </span>
                    <div className="flex gap-2">
                      {live.savedSummary.recorded_frames > 0 && (
                        <a
                          href={getExportUrl(live.savedSummary.job_id, 'media')}
                          download
                          className="border border-[#00d8ff] px-2.5 py-1 text-[10px] text-[#00d8ff]"
                        >
                          EXPORT VIDEO
                        </a>
                      )}
                      <a
                        href={getExportUrl(live.savedSummary.job_id, 'csv')}
                        download
                        className="border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-white"
                      >
                        CSV
                      </a>
                      <a
                        href={getExportUrl(live.savedSummary.job_id, 'json')}
                        download
                        className="border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-white"
                      >
                        JSON
                      </a>
                    </div>
                  </div>
                )}
              </div>
            ) : sourceMode === 'image' ? (
              <div className="space-y-4">
                <MediaUploadZone
                  mode="image"
                  file={imageFile}
                  onFileSelect={setImageFile}
                  maxSizeMb={25}
                  disabled={submitting}
                />

                {error && (
                  <div
                    role="alert"
                    className="font-hud-mono flex items-center gap-2 border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                {activeJob?.media_type === 'image' && activeJob.status === 'completed' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {activeJob.input_url && (
                        <div className="border border-[#0e3a4a] bg-[#02070d] p-2">
                          <div className="font-hud-mono mb-1 text-[10px] text-[#648797] uppercase">
                            ORIGINAL IMAGE
                          </div>
                          <img
                            src={activeJob.input_url}
                            alt="Original image"
                            className="max-h-[340px] w-full object-contain"
                          />
                        </div>
                      )}
                      {activeJob.output_media_url && (
                        <div className="border border-[#0e3a4a] bg-[#02070d] p-2">
                          <div className="font-hud-mono mb-1 text-[10px] text-[#00d8ff] uppercase">
                            ANNOTATED OBJECTS ({activeJob.detection_count})
                          </div>
                          <img
                            src={activeJob.output_media_url}
                            alt="Annotated image"
                            className="max-h-[340px] w-full object-contain"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {activeJob.has_output_media && (
                        <a
                          href={getExportUrl(activeJob.id, 'media')}
                          download
                          className="font-hud-mono inline-flex items-center gap-1.5 border border-[#00d8ff] bg-[#00d8ff]/15 px-3 py-1.5 text-[11px] font-semibold text-[#00d8ff] uppercase"
                        >
                          <Download className="h-3.5 w-3.5" /> EXPORT IMAGE
                        </a>
                      )}
                      {activeJob.has_output_csv && (
                        <a
                          href={getExportUrl(activeJob.id, 'csv')}
                          download
                          className="font-hud-mono inline-flex items-center gap-1.5 border border-[#0e3a4a] px-3 py-1.5 text-[11px] text-[#cde8f2] uppercase"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
                        </a>
                      )}
                      {activeJob.has_output_json && (
                        <a
                          href={getExportUrl(activeJob.id, 'json')}
                          download
                          className="font-hud-mono inline-flex items-center gap-1.5 border border-[#0e3a4a] px-3 py-1.5 text-[11px] text-[#cde8f2] uppercase"
                        >
                          <FileJson className="h-3.5 w-3.5" /> JSON
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {recentTrackingJobs.length > 0 && (
                  <div className="flex justify-end">
                    <select
                      aria-label="Load previous tracking job"
                      value={activeJob?.id ?? ''}
                      onChange={(e) => {
                        const id = e.target.value
                        if (id) {
                          fetchJobDetail(id)
                            .then((d) => {
                              setActiveJob(d)
                              if (d.media_type === 'image') setSourceMode('image')
                            })
                            .catch(() => {})
                        }
                      }}
                      className="font-hud-mono border border-[#0e3a4a] bg-[#02070d] px-2.5 py-1 text-[11px] text-[#22d3ee]"
                    >
                      <option value="">LOAD SAVED JOB...</option>
                      {recentTrackingJobs.map((j) => (
                        <option key={j.id} value={j.id}>
                          {j.input_filename} ({j.unique_tracked_count} tracks / {j.detection_count}{' '}
                          det)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <MediaUploadZone
                  mode="video"
                  file={videoFile}
                  onFileSelect={setVideoFile}
                  maxSizeMb={300}
                  disabled={submitting || isRunning}
                />

                {error && (
                  <div
                    role="alert"
                    className="font-hud-mono flex items-center gap-2 border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                {activeJob && isRunning && (
                  <div className="space-y-1.5 border border-[#0e3a4a] bg-[#030b12] p-3">
                    <div className="font-hud-mono flex justify-between text-xs">
                      <span className="text-[#cde8f2]">
                        FRAME {activeJob.processed_frames} / {activeJob.total_frames || '?'}
                      </span>
                      <span className="text-[#00d8ff]">
                        {activeJob.progress_percent.toFixed(1)}% &bull;{' '}
                        {activeJob.processing_fps
                          ? `${activeJob.processing_fps.toFixed(1)} FPS`
                          : '...'}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#0b2330]">
                      <div
                        className="h-full bg-[#00d8ff]"
                        style={{ width: `${activeJob.progress_percent}%` }}
                      />
                    </div>
                  </div>
                )}

                {activeJob?.media_type === 'video' &&
                  activeJob.status === 'completed' &&
                  activeJob.has_output_media && (
                    <div className="space-y-3">
                      <VideoFramePlayer
                        jobId={activeJob.id}
                        totalFrames={activeJob.processed_frames || activeJob.total_frames}
                        fps={activeJob.source_fps}
                        streamUrl={activeJob.output_stream_url}
                        title="BYTETRACK ANNOTATED STREAM"
                      />
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={getExportUrl(activeJob.id, 'media')}
                          download
                          className="font-hud-mono inline-flex items-center gap-1.5 border border-[#00d8ff] bg-[#00d8ff]/15 px-3 py-1.5 text-[11px] font-semibold text-[#00d8ff] uppercase"
                        >
                          <Download className="h-3.5 w-3.5" /> EXPORT VIDEO
                        </a>
                        {activeJob.has_output_csv && (
                          <a
                            href={getExportUrl(activeJob.id, 'csv')}
                            download
                            className="font-hud-mono inline-flex items-center gap-1.5 border border-[#0e3a4a] px-3 py-1.5 text-[11px] text-[#cde8f2] uppercase"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
                          </a>
                        )}
                        {activeJob.has_output_json && (
                          <a
                            href={getExportUrl(activeJob.id, 'json')}
                            download
                            className="font-hud-mono inline-flex items-center gap-1.5 border border-[#0e3a4a] px-3 py-1.5 text-[11px] text-[#cde8f2] uppercase"
                          >
                            <FileJson className="h-3.5 w-3.5" /> JSON
                          </a>
                        )}
                      </div>
                    </div>
                  )}
              </div>
            )}
          </HudCard>
        </div>

        {/* Right Panel: TRACK / OBJECT INFORMATION + CONFIGURATION */}
        <div className="space-y-5 lg:col-span-4">
          <HudCard title={sourceMode === 'image' ? 'DETECTED OBJECTS' : 'TRACK INFORMATION'}>
            {sourceMode === 'image' ? (
              imageDetections.length === 0 ? (
                <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-4 text-center text-xs text-[#648797]">
                  Upload an image and click Analyze Image to inspect detected objects.
                </div>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {imageDetections.map((det, idx) => (
                    <div
                      key={idx}
                      className="font-hud-mono flex items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#030b12] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            TRACK_DOT_COLORS[idx % TRACK_DOT_COLORS.length]
                          }`}
                        />
                        <span className="font-semibold text-white capitalize">
                          #{idx + 1} — {det.class_name}
                        </span>
                      </div>
                      <span className="text-[#00d8ff]">{(det.confidence * 100).toFixed(0)}%</span>
                    </div>
                  ))}
                </div>
              )
            ) : displayedTracks.length === 0 ? (
              <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-4 text-center text-xs text-[#648797]">
                No tracked objects yet. Run video or live camera tracking to populate active IDs.
              </div>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {displayedTracks.slice(0, 12).map((t, idx) => (
                  <div
                    key={t.track_id}
                    className="font-hud-mono flex items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#030b12] px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          TRACK_DOT_COLORS[idx % TRACK_DOT_COLORS.length]
                        }`}
                      />
                      <span className="font-semibold text-white capitalize">
                        ID {t.track_id} — {t.class_name}
                      </span>
                    </div>
                    <span
                      className={
                        t.status === 'active'
                          ? 'text-emerald-400 capitalize'
                          : 'text-[#648797] capitalize'
                      }
                    >
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </HudCard>

          <HudCard title="TRACKING CONFIGURATION" subtitle="BYTETRACK & DETECTION PARAMETERS">
            <div className="space-y-3.5">
              <div>
                <div className="font-hud-mono mb-1 flex justify-between text-xs">
                  <span className="text-[#2e8ba6] uppercase">CONFIDENCE</span>
                  <span className="font-bold text-[#00d8ff]">{conf.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={conf}
                  onChange={(e) => setConf(Number(e.target.value))}
                  className="w-full accent-[#00d8ff]"
                />
              </div>

              {sourceMode !== 'image' && (
                <>
                  <div>
                    <div className="font-hud-mono mb-1 flex justify-between text-xs">
                      <span className="text-[#2e8ba6] uppercase">TRACK BUFFER</span>
                      <span className="font-bold text-[#00d8ff]">{trackBuffer}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={120}
                      step={5}
                      value={trackBuffer}
                      onChange={(e) => setTrackBuffer(Number(e.target.value))}
                      className="w-full accent-[#00d8ff]"
                    />
                  </div>

                  <div>
                    <div className="font-hud-mono mb-1 flex justify-between text-xs">
                      <span className="text-[#2e8ba6] uppercase">MATCH THRESHOLD</span>
                      <span className="font-bold text-[#00d8ff]">{matchThresh.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={0.95}
                      step={0.05}
                      value={matchThresh}
                      onChange={(e) => setMatchThresh(Number(e.target.value))}
                      className="w-full accent-[#00d8ff]"
                    />
                  </div>
                </>
              )}

              <select
                aria-label="Inference resolution"
                value={imgsz}
                onChange={(e) => setImgsz(Number(e.target.value))}
                className="font-hud-mono w-full border border-[#0e3a4a] bg-[#02070d] px-3 py-1.5 text-xs text-white"
              >
                {[320, 480, 640, 800, 960].map((s) => (
                  <option key={s} value={s}>
                    Resolution: {s}px
                  </option>
                ))}
              </select>

              <ClassSelector
                classes={classes}
                selectedIds={selectedClasses}
                onChange={setSelectedClasses}
              />

              <div className="grid grid-cols-2 gap-2 border-t border-[#0e3a4a] pt-2.5 text-xs">
                {[
                  ...(sourceMode !== 'image' ? ([['IDs', showIds, setShowIds]] as const) : []),
                  ['Labels', showLabels, setShowLabels],
                  ['Boxes', showBoxes, setShowBoxes],
                  ...(sourceMode !== 'image' ? ([['Trails', showTrails, setShowTrails]] as const) : []),
                ].map(([label, checked, setter]) => (
                  <label
                    key={label as string}
                    className="font-hud-mono flex cursor-pointer items-center justify-between border border-[#0e3a4a] bg-[#02070d] px-2.5 py-1.5 text-[#cde8f2]"
                  >
                    <span>{label as string}</span>
                    <input
                      type="checkbox"
                      checked={checked as boolean}
                      onChange={(e) =>
                        (setter as React.Dispatch<React.SetStateAction<boolean>>)(e.target.checked)
                      }
                      className="accent-[#00d8ff]"
                    />
                  </label>
                ))}
              </div>

              {sourceMode === 'image' && (
                <button
                  type="button"
                  disabled={submitting || !imageFile}
                  onClick={handleRunImageAnalysis}
                  className="font-hud-mono flex w-full items-center justify-center gap-2 rounded bg-emerald-600 px-4 py-2 text-xs font-bold text-white uppercase disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  {submitting ? 'ANALYZING...' : 'ANALYZE IMAGE'}
                </button>
              )}

              {sourceMode === 'video' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {(['mp4', 'avi'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setOutputFormat(fmt)}
                        className={`font-hud-mono border py-1 text-xs uppercase ${
                          outputFormat === fmt
                            ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                            : 'border-[#0e3a4a] bg-[#02070d] text-[#9cb7c4]'
                        }`}
                      >
                        .{fmt}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={submitting || isRunning || !videoFile}
                      onClick={handleRunVideoTracking}
                      className="font-hud-mono flex flex-1 items-center justify-center gap-2 rounded bg-emerald-600 px-4 py-2 text-xs font-bold text-white uppercase disabled:opacity-45"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {isRunning ? 'TRACKING...' : 'RUN TRACKING'}
                    </button>
                    {isRunning && (
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="font-hud-mono rounded bg-red-600 px-3 py-2 text-xs font-bold text-white uppercase"
                      >
                        STOP
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="font-hud-mono flex items-start gap-2 border border-[#0e3a4a] bg-[#02070d] p-2 text-[10px] text-[#648797]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2e8ba6]" />
                <span>
                  {sourceMode === 'image'
                    ? 'Single-image mode detects objects and bounding boxes; upload a video or use Live Camera for temporal ByteTrack IDs.'
                    : 'ByteTrack maintains persistent IDs across frames; IDs may reassign after extended occlusion or scene exit.'}
                </span>
              </div>
            </div>
          </HudCard>
        </div>
      </div>

      {/* Bottom Table: Track Lifecycle Table (Video/Webcam) or Object Table (Image) */}
      <HudCard
        title={sourceMode === 'image' ? 'IMAGE DETECTION TABLE' : 'TRACK LIFECYCLE TABLE'}
        rightTag={
          <span className="font-hud-mono text-xs text-[#00d8ff]">
            {sourceMode === 'image'
              ? `${imageDetections.length} OBJECTS`
              : `${displayedTracks.length} UNIQUE OBJECTS`}
          </span>
        }
      >
        {sourceMode === 'image' ? (
          imageDetections.length === 0 ? (
            <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-6 text-center text-xs text-[#648797]">
              NO IMAGE DETECTIONS YET.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="font-hud-mono w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#0e3a4a] text-[10px] text-[#2e8ba6] uppercase">
                    <th className="py-2 pr-3">Object #</th>
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Confidence</th>
                    <th className="py-2 pr-3">Frame</th>
                    <th className="py-2">Bounding Box (x1, y1, x2, y2)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0e3a4a]/40">
                  {imageDetections.map((det, idx) => (
                    <tr key={idx} className="hover:bg-[#081a26]">
                      <td className="py-2 pr-3 font-bold text-[#00d8ff]">#{idx + 1}</td>
                      <td className="py-2 pr-3 text-white uppercase">{det.class_name}</td>
                      <td className="py-2 pr-3 text-[#22d3ee]">
                        {(det.confidence * 100).toFixed(1)}%
                      </td>
                      <td className="py-2 pr-3 text-[#9cb7c4]">F0 (Single Image)</td>
                      <td className="py-2 text-[#9cb7c4]">
                        [{det.bbox.map((v) => Math.round(v)).join(', ')}]
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : displayedTracks.length === 0 ? (
          <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-6 text-center text-xs text-[#648797]">
            NO TRACK DATA LOADED.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="font-hud-mono w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#0e3a4a] text-[10px] text-[#2e8ba6] uppercase">
                  <th className="py-2 pr-3">Track ID</th>
                  <th className="py-2 pr-3">Class</th>
                  <th className="py-2 pr-3">First Frame / Time</th>
                  <th className="py-2 pr-3">Last Frame / Time</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Observations</th>
                  <th className="py-2 pr-3">Avg Conf</th>
                  <th className="py-2">Trail (px)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0e3a4a]/40">
                {displayedTracks.map((t) => (
                  <tr key={t.track_id} className="hover:bg-[#081a26]">
                    <td className="py-2 pr-3 font-bold text-[#00d8ff]">#{t.track_id}</td>
                    <td className="py-2 pr-3 text-white uppercase">{t.class_name}</td>
                    <td className="py-2 pr-3 text-[#9cb7c4]">
                      F{t.first_frame} ({t.first_time_sec.toFixed(2)}s)
                    </td>
                    <td className="py-2 pr-3 text-[#9cb7c4]">
                      F{t.last_frame} ({t.last_time_sec.toFixed(2)}s)
                    </td>
                    <td className="py-2 pr-3 text-white">{t.duration_sec.toFixed(2)}s</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                          t.status === 'active'
                            ? 'bg-[#00d8ff]/15 text-[#00d8ff]'
                            : t.status === 'lost'
                              ? 'bg-amber-950/60 text-amber-300'
                              : 'bg-[#0e3a4a]/60 text-[#cde8f2]'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-white">{t.observation_count}</td>
                    <td className="py-2 pr-3 text-[#22d3ee]">
                      {(t.avg_confidence * 100).toFixed(1)}%
                    </td>
                    <td className="py-2 text-[#9cb7c4]">{t.trail_length_px.toFixed(1)}</td>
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
