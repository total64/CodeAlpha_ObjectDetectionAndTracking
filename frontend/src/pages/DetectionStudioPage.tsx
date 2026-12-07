import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  Pause,
  Play,
  RefreshCw,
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
  getExportUrl,
  runImageDetection,
  runVideoDetection,
} from '../services/api'
import type { AppSettings, ClassItem, JobDetail, LiveMode } from '../types/api'

interface DetectionStudioPageProps {
  classes: ClassItem[]
  settings: AppSettings | null
  initialJobId: string | null
  onJobCompleted: () => void
}

const IMAGE_SIZES = [320, 480, 640, 800, 960] as const

export function DetectionStudioPage({
  classes,
  settings,
  initialJobId,
  onJobCompleted,
}: DetectionStudioPageProps) {
  const [mediaMode, setMediaMode] = useState<'video' | 'webcam' | 'image'>('image')
  const [file, setFile] = useState<File | null>(null)
  const [conf, setConf] = useState<number>(settings?.default_confidence ?? 0.25)
  const [imgsz, setImgsz] = useState<number>(settings?.default_image_size ?? 640)
  const [selectedClasses, setSelectedClasses] = useState<number[]>([])
  const [showBoxes, setShowBoxes] = useState<boolean>(settings?.show_boxes ?? true)
  const [showLabels, setShowLabels] = useState<boolean>(settings?.show_labels ?? true)
  const [showIds, setShowIds] = useState<boolean>(true)
  const [showTrails, setShowTrails] = useState<boolean>(settings?.show_trails ?? true)
  const [saveOutput, setSaveOutput] = useState<boolean>(settings?.auto_save ?? true)
  const [outputFormat, setOutputFormat] = useState<'mp4' | 'avi'>(
    settings?.output_video_format ?? 'mp4'
  )

  // Live webcam specific state
  const [liveMode, setLiveMode] = useState<LiveMode>('detection')
  const [trackBuffer, setTrackBuffer] = useState<number>(settings?.default_track_buffer ?? 30)
  const [matchThresh, setMatchThresh] = useState<number>(settings?.default_match_thresh ?? 0.8)

  const [submitting, setSubmitting] = useState(false)
  const [activeJob, setActiveJob] = useState<JobDetail | null>(null)
  const [compareMode, setCompareMode] = useState<'side' | 'processed' | 'original'>('side')
  const [error, setError] = useState<string | null>(null)

  const live = useLiveCamera(
    {
      mode: liveMode,
      conf,
      imgsz: mediaMode === 'webcam' ? Math.min(640, imgsz) : imgsz,
      classes: selectedClasses,
      trackBuffer,
      matchThresh,
      showBoxes,
      showLabels,
      showIds,
      showTrails,
    },
    onJobCompleted
  )

  useEffect(() => {
    if (!initialJobId) return
    let mounted = true
    fetchJobDetail(initialJobId)
      .then((detail) => {
        if (!mounted) return
        setActiveJob(detail)
        setMediaMode(detail.media_type === 'video' ? 'video' : 'image')
      })
      .catch((err) => {
        if (mounted) setError(extractApiError(err))
      })
    return () => {
      mounted = false
    }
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
        }
      } catch (err) {
        setError(extractApiError(err))
      }
    }, 800)
    return () => window.clearInterval(timer)
  }, [activeJob, onJobCompleted])

  async function handleRunUploadDetection() {
    if (!file) {
      setError(`Please select a ${mediaMode} file first.`)
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('conf', String(conf))
      fd.append('imgsz', String(imgsz))
      if (selectedClasses.length > 0) {
        fd.append('classes', selectedClasses.join(','))
      }
      fd.append('show_boxes', String(showBoxes))
      fd.append('show_labels', String(showLabels))
      fd.append('save_output', String(saveOutput))

      if (mediaMode === 'image') {
        const result = await runImageDetection(fd)
        setActiveJob(result)
        onJobCompleted()
      } else {
        fd.append('output_format', outputFormat)
        const queued = await runVideoDetection(fd)
        const detail = await fetchJobDetail(queued.id)
        setActiveJob(detail)
      }
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancelVideo() {
    if (!activeJob) return
    try {
      await cancelJob(activeJob.id)
      const detail = await fetchJobDetail(activeJob.id)
      setActiveJob(detail)
    } catch (err) {
      setError(extractApiError(err))
    }
  }

  const isVideoJobRunning = activeJob?.status === 'queued' || activeJob?.status === 'processing'
  const isWebcamActive = live.cameraStatus === 'ready' || live.cameraStatus === 'paused'

  const liveClassCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const det of live.latestResult?.detections ?? []) {
      counts[det.class_name] = (counts[det.class_name] ?? 0) + 1
    }
    return counts
  }, [live.latestResult])

  const canvasBadge =
    mediaMode === 'webcam'
      ? live.cameraStatus === 'error'
        ? 'Error'
        : live.cameraStatus === 'paused'
          ? 'Paused'
          : isWebcamActive
            ? liveMode === 'tracking'
              ? 'Live Tracking'
              : liveMode === 'detection'
                ? 'Live Detection'
                : 'Camera Preview'
            : 'Ready'
      : isVideoJobRunning
        ? 'Processing'
        : activeJob?.status === 'completed'
          ? 'Completed'
          : 'Ready'

  const personFilterActive = selectedClasses.length === 1 && selectedClasses[0] === 0
  const vehicleFilterActive =
    selectedClasses.length === 4 && [2, 3, 5, 7].every((id) => selectedClasses.includes(id))

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* LEFT PANEL: INPUT & CONTROLS (matching Screenshot 2) */}
      <div className="space-y-4 lg:col-span-3">
        <HudCard title="INPUT & CONTROLS">
          <div className="space-y-4">
            {/* Mode Switcher: Video | Webcam | Image */}
            <div className="grid grid-cols-3 rounded-lg border border-[#0e3a4a] bg-[#02070d] p-1">
              {(
                [
                  ['video', 'Video'],
                  ['webcam', 'Webcam'],
                  ['image', 'Image'],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  disabled={submitting || isVideoJobRunning}
                  onClick={() => {
                    if (mediaMode === 'webcam' && m !== 'webcam' && isWebcamActive) {
                      live.stopCamera(false)
                    }
                    setMediaMode(m)
                    setError(null)
                  }}
                  className={`font-hud-mono rounded-md py-1.5 text-[11px] font-semibold transition ${
                    mediaMode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-[#8bb1c2] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {mediaMode === 'webcam' ? (
              <div className="space-y-3">
                {/* Camera Permission & Device Selection */}
                <div className="border border-[#0e3a4a] bg-[#02070d] p-3">
                  <div className="font-hud-mono mb-2 flex items-center justify-between text-[10px] uppercase">
                    <span className="text-[#2e8ba6]">CAMERA PERMISSION</span>
                    <span
                      className={
                        live.permission === 'granted'
                          ? 'text-emerald-400'
                          : live.permission === 'denied' || live.permission === 'unavailable'
                            ? 'text-red-400'
                            : 'text-[#00d8ff]'
                      }
                    >
                      {live.permission}
                    </span>
                  </div>

                  <label className="font-hud-mono mb-1 block text-[10px] text-[#648797] uppercase">
                    CAMERA DEVICE
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Select camera device"
                      value={live.selectedDeviceId}
                      onChange={(e) => {
                        live.setSelectedDeviceId(e.target.value)
                        if (isWebcamActive) {
                          live.startCamera(e.target.value)
                        }
                      }}
                      className="font-hud-mono min-w-0 flex-1 border border-[#0e3a4a] bg-[#05111a] px-2 py-1.5 text-xs text-white"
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
                    <button
                      type="button"
                      onClick={() => live.refreshDevices()}
                      title="Refresh camera devices"
                      className="border border-[#0e3a4a] bg-[#05111a] px-2 text-[#22d3ee] hover:border-[#00d8ff]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Clear Distinction: Preview | Detection | Tracking */}
                <div>
                  <span className="font-hud-mono mb-1.5 block text-[10px] text-[#2e8ba6] uppercase">
                    LIVE PIPELINE MODE
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        ['preview', 'Preview'],
                        ['detection', 'Detect'],
                        ['tracking', 'Track'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setLiveMode(m)}
                        className={`font-hud-mono border py-1.5 text-[10px] font-semibold uppercase ${
                          liveMode === m
                            ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                            : 'border-[#0e3a4a] bg-[#02070d] text-[#9cb7c4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Explicit User-Controlled Recording */}
                <div className="space-y-2 border border-[#0e3a4a] bg-[#02070d] p-2.5">
                  <div className="font-hud-mono flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-[#cde8f2]">
                      <Video className="h-3.5 w-3.5 text-[#00d8ff]" />
                      RECORD SESSION
                    </span>
                    <button
                      type="button"
                      disabled={!isWebcamActive}
                      onClick={() => live.toggleRecording(!live.recordingActive, outputFormat)}
                      className={`font-hud-mono rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                        live.recordingActive
                          ? 'bg-red-600 text-white'
                          : 'border border-[#0e3a4a] text-[#22d3ee] disabled:opacity-40'
                      }`}
                    >
                      {live.recordingActive ? `REC (${live.recordedFrames}f)` : 'START REC'}
                    </button>
                  </div>
                  <p className="font-hud-mono text-[10px] text-[#648797]">
                    Records original + annotated {outputFormat.toUpperCase()} only when enabled.
                  </p>
                </div>
              </div>
            ) : (
              <MediaUploadZone
                mode={mediaMode}
                file={file}
                onFileSelect={setFile}
                maxSizeMb={mediaMode === 'image' ? 25 : 300}
                disabled={submitting || isVideoJobRunning}
              />
            )}

            {/* Confidence Slider */}
            <div>
              <div className="font-hud-mono mb-1.5 flex justify-between text-xs">
                <span className="text-[#cde8f2]">Confidence</span>
                <span className="font-bold text-[#00d8ff]">{conf.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.05}
                max={0.95}
                step={0.05}
                value={conf}
                onChange={(e) => setConf(Number(e.target.value))}
                className="w-full cursor-pointer accent-[#00d8ff]"
              />
            </div>

            {/* Inference Resolution */}
            <div>
              <label className="font-hud-mono mb-1 block text-[10px] text-[#2e8ba6] uppercase">
                INFERENCE RESOLUTION
              </label>
              <div className="grid grid-cols-5 gap-1">
                {IMAGE_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setImgsz(size)}
                    className={`font-hud-mono border py-1 text-[10px] ${
                      imgsz === size
                        ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                        : 'border-[#0e3a4a] bg-[#02070d] text-[#9cb7c4]'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            {/* Overlay Toggles */}
            <div className="space-y-2 border-t border-[#0e3a4a] pt-3">
              <label className="font-hud-mono flex cursor-pointer items-center justify-between text-xs text-[#cde8f2]">
                <span>Show Labels</span>
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                  className="accent-[#00d8ff]"
                />
              </label>
              <label className="font-hud-mono flex cursor-pointer items-center justify-between text-xs text-[#cde8f2]">
                <span>Draw Boxes</span>
                <input
                  type="checkbox"
                  checked={showBoxes}
                  onChange={(e) => setShowBoxes(e.target.checked)}
                  className="accent-[#00d8ff]"
                />
              </label>
              {mediaMode === 'webcam' && liveMode === 'tracking' && (
                <>
                  <label className="font-hud-mono flex cursor-pointer items-center justify-between text-xs text-[#cde8f2]">
                    <span>Show Tracking IDs</span>
                    <input
                      type="checkbox"
                      checked={showIds}
                      onChange={(e) => setShowIds(e.target.checked)}
                      className="accent-[#00d8ff]"
                    />
                  </label>
                  <label className="font-hud-mono flex cursor-pointer items-center justify-between text-xs text-[#cde8f2]">
                    <span>Show Motion Trails</span>
                    <input
                      type="checkbox"
                      checked={showTrails}
                      onChange={(e) => setShowTrails(e.target.checked)}
                      className="accent-[#00d8ff]"
                    />
                  </label>
                  <div>
                    <div className="font-hud-mono mb-1 flex justify-between text-[10px] text-[#648797]">
                      <span>TRACK BUFFER</span>
                      <span className="text-[#00d8ff]">{trackBuffer}f</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={90}
                      step={5}
                      value={trackBuffer}
                      onChange={(e) => setTrackBuffer(Number(e.target.value))}
                      className="w-full accent-[#00d8ff]"
                    />
                  </div>
                  <div>
                    <div className="font-hud-mono mb-1 flex justify-between text-[10px] text-[#648797]">
                      <span>MATCH THRESHOLD</span>
                      <span className="text-[#00d8ff]">{matchThresh.toFixed(2)}</span>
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
              {(mediaMode === 'video' || mediaMode === 'webcam') && (
                <div>
                  <span className="font-hud-mono mb-1 block text-[10px] text-[#2e8ba6] uppercase">
                    VIDEO OUTPUT FORMAT
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['mp4', 'avi'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setOutputFormat(fmt)}
                        className={`font-hud-mono border py-1 text-[10px] uppercase ${
                          outputFormat === fmt
                            ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                            : 'border-[#0e3a4a] bg-[#02070d] text-[#9cb7c4]'
                        }`}
                      >
                        .{fmt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {mediaMode !== 'webcam' && (
                <label className="font-hud-mono flex cursor-pointer items-center justify-between text-xs text-[#cde8f2]">
                  <span>Save Result</span>
                  <input
                    type="checkbox"
                    checked={saveOutput}
                    onChange={(e) => setSaveOutput(e.target.checked)}
                    className="accent-[#00d8ff]"
                  />
                </label>
              )}
            </div>
          </div>
        </HudCard>
      </div>

      {/* CENTER PANEL: Object Detection | Live Canvas (Start Camera / Running / Start at TOP of box) */}
      <div className="space-y-4 lg:col-span-6">
        <HudCard
          title="Object Detection | Live Canvas"
          rightTag={
            <span className="font-hud-mono rounded border border-[#0e3a4a] bg-[#031422] px-2.5 py-0.5 text-[11px] font-semibold text-[#00d8ff]">
              {canvasBadge}
            </span>
          }
        >
          {/* Top Action Bar inside Object Detection | Live Canvas */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#0e3a4a] bg-[#030b12] p-2.5">
            {mediaMode === 'webcam' ? (
              !isWebcamActive ? (
                <button
                  type="button"
                  disabled={live.cameraStatus === 'requesting'}
                  onClick={() => live.startCamera()}
                  className="font-hud-mono inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  {live.cameraStatus === 'requesting'
                    ? 'REQUESTING CAMERA...'
                    : 'Start Camera'}
                </button>
              ) : (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLiveMode('detection')}
                    className={`font-hud-mono rounded-md border px-3 py-1.5 text-[11px] font-bold uppercase ${
                      liveMode === 'detection'
                        ? 'border-emerald-400 bg-emerald-600 text-white'
                        : 'border-[#0e3a4a] bg-[#041019] text-[#cde8f2]'
                    }`}
                  >
                    Start Detection
                  </button>
                  <button
                    type="button"
                    onClick={() => setLiveMode('tracking')}
                    className={`font-hud-mono rounded-md border px-3 py-1.5 text-[11px] font-bold uppercase ${
                      liveMode === 'tracking'
                        ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                        : 'border-[#0e3a4a] bg-[#041019] text-[#cde8f2]'
                    }`}
                  >
                    Start Tracking
                  </button>
                  <button
                    type="button"
                    onClick={live.togglePause}
                    className="font-hud-mono inline-flex items-center gap-1 rounded-md border border-[#0e3a4a] bg-[#041019] px-3 py-1.5 text-xs text-white hover:border-[#00d8ff]"
                  >
                    {live.paused ? (
                      <>
                        <Play className="h-3.5 w-3.5" /> Resume
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </>
                    )}
                  </button>
                  {liveMode === 'tracking' && (
                    <button
                      type="button"
                      onClick={live.resetTrackIds}
                      className="font-hud-mono inline-flex items-center gap-1 rounded border border-[#0e3a4a] bg-[#02070d] px-2.5 py-1.5 text-[11px] text-[#22d3ee] hover:border-[#00d8ff]"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset IDs
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => live.saveAndStopSession()}
                    className="font-hud-mono ml-auto inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-red-500"
                  >
                    <Square className="h-3.5 w-3.5" /> Stop Camera
                  </button>
                </div>
              )
            ) : (
              <div className="flex w-full flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting || isVideoJobRunning || !file}
                  onClick={handleRunUploadDetection}
                  className="font-hud-mono inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play className="h-4 w-4" />
                  {submitting
                    ? 'Uploading...'
                    : isVideoJobRunning
                      ? 'Running...'
                      : 'Running / Start'}
                </button>
                <button
                  type="button"
                  disabled={!isVideoJobRunning}
                  onClick={handleCancelVideo}
                  className="font-hud-mono inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Square className="h-3.5 w-3.5" /> Stop
                </button>
              </div>
            )}
          </div>
          {mediaMode === 'webcam' ? (
            <div className="space-y-3">
              {(live.error || error) && (
                <div
                  role="alert"
                  className="font-hud-mono flex flex-wrap items-center justify-between gap-2 border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                    <span>{live.error || error}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => live.startCamera()}
                    className="rounded border border-red-500 px-2.5 py-0.5 text-[10px] font-bold text-white uppercase hover:bg-red-800/40"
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
                placeholderText="CLICK 'START CAMERA' TO REQUEST WEBCAM ACCESS AND STREAM REAL-TIME YOLO26N / BYTETRACK INFERENCE."
              />

              {/* Bottom Telemetry & Controls Bar */}
              <div className="font-hud-mono flex flex-wrap items-center justify-between gap-2 border-t border-[#0e3a4a] pt-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="text-[#cde8f2]">
                    Objects:{' '}
                    <strong className="text-[#00d8ff]">
                      {live.latestResult?.detected_count ?? 0}
                    </strong>
                  </span>
                  {liveMode === 'tracking' && (
                    <span className="text-[#cde8f2]">
                      Unique Tracks:{' '}
                      <strong className="text-[#00d8ff]">
                        {live.latestResult?.unique_tracked_count ?? 0}
                      </strong>
                    </span>
                  )}
                  <span className="text-[#9cb7c4]">
                    FPS:{' '}
                    <strong className="text-white">
                      {(live.latestResult?.processing_fps ?? 0).toFixed(1)}
                    </strong>
                  </span>
                  <span className="text-[#9cb7c4]">
                    Inference:{' '}
                    <strong className="text-white">
                      {(live.latestResult?.inference_time_ms ?? 0).toFixed(1)} ms
                    </strong>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!isWebcamActive}
                  onClick={live.togglePause}
                  className="font-hud-mono rounded border border-[#0e3a4a] bg-[#041019] px-3 py-1 text-[11px] text-white hover:border-[#00d8ff] disabled:opacity-40"
                >
                  Play / Pause
                </button>
              </div>

              {/* Saved Live Session Summary & Export Bar */}
              {live.savedSummary && (
                <div className="space-y-2 border border-[#00d8ff]/40 bg-[#04141f] p-3">
                  <div className="font-hud-mono flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-[#00d8ff]">
                      <CheckCircle2 className="h-4 w-4" />
                      SESSION SAVED ({live.savedSummary.total_detections} DETECTIONS,{' '}
                      {live.savedSummary.unique_tracked_count} TRACKS)
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {live.savedSummary.recorded_frames > 0 && (
                        <>
                          <a
                            href={getExportUrl(live.savedSummary.job_id, 'media')}
                            download
                            className="inline-flex items-center gap-1 border border-[#00d8ff] bg-[#00d8ff]/15 px-2.5 py-1 text-[10px] text-[#00d8ff] uppercase"
                          >
                            <Download className="h-3 w-3" /> ANNOTATED VIDEO
                          </a>
                          <a
                            href={getExportUrl(live.savedSummary.job_id, 'input')}
                            download
                            className="inline-flex items-center gap-1 border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-[#cde8f2] uppercase"
                          >
                            <Download className="h-3 w-3" /> ORIGINAL VIDEO
                          </a>
                        </>
                      )}
                      <a
                        href={getExportUrl(live.savedSummary.job_id, 'json')}
                        download
                        className="inline-flex items-center gap-1 border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-[#cde8f2] uppercase"
                      >
                        <FileJson className="h-3 w-3" /> JSON
                      </a>
                      <a
                        href={getExportUrl(live.savedSummary.job_id, 'csv')}
                        download
                        className="inline-flex items-center gap-1 border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-[#cde8f2] uppercase"
                      >
                        <FileSpreadsheet className="h-3 w-3" /> CSV
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="font-hud-mono flex items-center gap-2 border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                  <span>{error}</span>
                </div>
              )}

              {activeJob && activeJob.media_type === 'video' && isVideoJobRunning && (
                <div className="space-y-1.5 border border-[#0e3a4a] bg-[#030b12] p-3">
                  <div className="font-hud-mono flex justify-between text-xs">
                    <span className="text-[#cde8f2]">
                      FRAME {activeJob.processed_frames} / {activeJob.total_frames || '?'}
                    </span>
                    <span className="text-[#00d8ff]">
                      {activeJob.progress_percent.toFixed(1)}% &bull;{' '}
                      {activeJob.processing_fps ? `${activeJob.processing_fps.toFixed(1)} FPS` : '...'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#0b2330]">
                    <div
                      className="h-full bg-[#00d8ff] transition-all"
                      style={{ width: `${activeJob.progress_percent}%` }}
                    />
                  </div>
                </div>
              )}

              {!activeJob || isVideoJobRunning ? (
                <div className="font-hud-mono flex min-h-[320px] items-center justify-center border border-[#0e3a4a] bg-[#02060b] p-6 text-center text-xs text-[#648797]">
                  {isVideoJobRunning
                    ? 'PROCESSING VIDEO ON CPU... ANNOTATED OUTPUT WILL APPEAR ON COMPLETION.'
                    : 'Select Video, Image, or Webcam in Detection Studio to stream'}
                </div>
              ) : activeJob.media_type === 'image' ? (
                <div className="space-y-3">
                  <div className="flex justify-end gap-1">
                    {(['side', 'processed', 'original'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCompareMode(m)}
                        className={`font-hud-mono border px-2 py-0.5 text-[10px] uppercase ${
                          compareMode === m
                            ? 'border-[#00d8ff] text-[#00d8ff]'
                            : 'border-[#0e3a4a] text-[#648797]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div
                    className={`grid gap-3 ${
                      compareMode === 'side' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {(compareMode === 'side' || compareMode === 'original') &&
                      activeJob.input_url && (
                        <img
                          src={activeJob.input_url}
                          alt="Original"
                          className="max-h-[360px] w-full border border-[#0e3a4a] bg-black object-contain"
                        />
                      )}
                    {(compareMode === 'side' || compareMode === 'processed') &&
                      activeJob.output_media_url && (
                        <img
                          src={activeJob.output_media_url}
                          alt="Processed"
                          className="max-h-[360px] w-full border border-[#0e3a4a] bg-black object-contain"
                        />
                      )}
                  </div>
                </div>
              ) : activeJob.status === 'completed' && activeJob.has_output_media ? (
                <VideoFramePlayer
                  jobId={activeJob.id}
                  totalFrames={activeJob.processed_frames || activeJob.total_frames}
                  fps={activeJob.source_fps}
                  streamUrl={activeJob.output_stream_url}
                />
              ) : (
                <div className="font-hud-mono border border-[#0e3a4a] bg-[#030b12] p-4 text-xs text-[#9cb7c4]">
                  Status: {activeJob.status.toUpperCase()} {activeJob.error_message ?? ''}
                </div>
              )}

              <div className="font-hud-mono flex flex-wrap items-center justify-between gap-2 border-t border-[#0e3a4a] pt-3 text-xs">
                <span>
                  Objects: <strong className="text-[#00d8ff]">{activeJob?.detection_count ?? 0}</strong>
                </span>
                {activeJob?.status === 'completed' && (
                  <div className="flex flex-wrap gap-2">
                    {activeJob.has_output_media && (
                      <a
                        href={getExportUrl(activeJob.id, 'media')}
                        download
                        className="inline-flex items-center gap-1 border border-[#00d8ff] bg-[#00d8ff]/15 px-2.5 py-1 text-[10px] text-[#00d8ff] uppercase"
                      >
                        <Download className="h-3 w-3" /> EXPORT MEDIA
                      </a>
                    )}
                    {activeJob.has_output_json && (
                      <a
                        href={getExportUrl(activeJob.id, 'json')}
                        download
                        className="inline-flex items-center gap-1 border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-[#cde8f2] uppercase"
                      >
                        <FileJson className="h-3 w-3" /> JSON
                      </a>
                    )}
                    {activeJob.has_output_csv && (
                      <a
                        href={getExportUrl(activeJob.id, 'csv')}
                        download
                        className="inline-flex items-center gap-1 border border-[#0e3a4a] px-2.5 py-1 text-[10px] text-[#cde8f2] uppercase"
                      >
                        <FileSpreadsheet className="h-3 w-3" /> CSV
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </HudCard>
      </div>

      {/* RIGHT PANEL: DETECTION CRITERIA & OBJECT INFO (matching Screenshot 2) */}
      <div className="space-y-4 lg:col-span-3">
        <HudCard title="DETECTION CRITERIA">
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setSelectedClasses(personFilterActive ? [] : [0])}
              className={`font-hud-mono flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                personFilterActive
                  ? 'border-[#00d8ff] bg-[#071f2e] text-white'
                  : 'border-[#0e3a4a] bg-[#030b12] text-[#cde8f2]'
              }`}
            >
              <span>Person Detection</span>
              <span className={personFilterActive ? 'text-emerald-400' : 'text-[#648797]'}>
                {personFilterActive ? '✓' : '−'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedClasses(vehicleFilterActive ? [] : [2, 3, 5, 7])}
              className={`font-hud-mono flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition ${
                vehicleFilterActive
                  ? 'border-[#00d8ff] bg-[#071f2e] text-white'
                  : 'border-[#0e3a4a] bg-[#030b12] text-[#cde8f2]'
              }`}
            >
              <span>Vehicle Tracking</span>
              <span className={vehicleFilterActive ? 'text-emerald-400' : 'text-[#648797]'}>
                {vehicleFilterActive ? '✓' : '−'}
              </span>
            </button>

            <div className="font-hud-mono flex items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#030b12] px-3 py-2.5 text-xs text-[#cde8f2]">
              <span>Confidence &gt; Threshold</span>
              <span className="text-emerald-400">✓</span>
            </div>

            <div className="font-hud-mono flex items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#030b12] px-3 py-2.5 text-xs text-[#cde8f2]">
              <span>Active Multi-Track</span>
              <span
                className={
                  mediaMode === 'webcam' && liveMode === 'tracking'
                    ? 'text-emerald-400'
                    : 'text-[#648797]'
                }
              >
                {mediaMode === 'webcam' && liveMode === 'tracking' ? '✓' : '−'}
              </span>
            </div>

            <ClassSelector
              classes={classes}
              selectedIds={selectedClasses}
              onChange={setSelectedClasses}
            />

            {/* Live / Job Object Information */}
            <div className="border-t border-[#0e3a4a] pt-3">
              <div className="font-hud-mono mb-2 text-[10px] tracking-[0.12em] text-[#2e8ba6] uppercase">
                OBJECT INFORMATION
              </div>
              {mediaMode === 'webcam' ? (
                Object.keys(liveClassCounts).length === 0 ? (
                  <p className="font-hud-mono text-[11px] text-[#648797]">
                    No active detections in current frame.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(liveClassCounts).map(([name, cnt]) => (
                      <span
                        key={name}
                        className="font-hud-mono border border-[#0e3a4a] bg-[#030b12] px-2 py-0.5 text-[11px] text-white uppercase"
                      >
                        {name}: <strong className="text-[#00d8ff]">{cnt}</strong>
                      </span>
                    ))}
                  </div>
                )
              ) : activeJob?.summary?.class_counts ? (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(activeJob.summary.class_counts).map(([name, cnt]) => (
                    <span
                      key={name}
                      className="font-hud-mono border border-[#0e3a4a] bg-[#030b12] px-2 py-0.5 text-[11px] text-white uppercase"
                    >
                      {name}: <strong className="text-[#00d8ff]">{cnt}</strong>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="font-hud-mono text-[11px] text-[#648797]">
                  Run detection to inspect class summary.
                </p>
              )}
            </div>

            {mediaMode === 'webcam' && (
              <button
                type="button"
                disabled={!isWebcamActive}
                onClick={live.captureSnapshotPng}
                className="font-hud-mono flex w-full items-center justify-center gap-2 rounded-lg border border-[#0e3a4a] bg-[#030b12] px-3 py-2 text-xs text-white transition hover:border-[#00d8ff] disabled:opacity-40"
              >
                <Camera className="h-3.5 w-3.5 text-[#00d8ff]" />
                Capture Snapshot (PNG)
              </button>
            )}
          </div>
        </HudCard>
      </div>
    </div>
  )
}
