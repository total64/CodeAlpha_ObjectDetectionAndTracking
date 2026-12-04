import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  CameraPermission,
  CameraStatus,
  LiveFrameResult,
  LiveMode,
  LiveSessionSummary,
} from '../types/api'

export interface CameraDeviceOption {
  deviceId: string
  label: string
}

export interface LiveCameraConfig {
  mode: LiveMode
  conf: number
  imgsz: number
  classes: number[]
  trackBuffer: number
  matchThresh: number
  showBoxes: boolean
  showLabels: boolean
  showIds: boolean
  showTrails: boolean
}

function mapMediaError(err: unknown): { message: string; denied: boolean } {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return {
          message:
            'Camera permission denied. Allow camera access in your browser settings and click Retry.',
          denied: true,
        }
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return {
          message: 'No webcam device detected on this machine. Connect a camera and retry.',
          denied: false,
        }
      case 'NotReadableError':
      case 'TrackStartError':
        return {
          message:
            'Selected camera is already in use by another application or hardware driver.',
          denied: false,
        }
      case 'OverconstrainedError':
        return {
          message: 'Selected camera does not support the requested resolution constraints.',
          denied: false,
        }
      case 'SecurityError':
        return {
          message: 'Camera access requires a secure origin (localhost or HTTPS).',
          denied: true,
        }
      default:
        return {
          message: `Camera error (${err.name}): ${err.message || 'Unable to start webcam.'}`,
          denied: false,
        }
    }
  }
  if (err instanceof Error) {
    return { message: err.message, denied: false }
  }
  return { message: 'Unable to access webcam.', denied: false }
}

export function useLiveCamera(config: LiveCameraConfig, onSessionSaved?: () => void) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const captureCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const inFlightRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const sessionIdRef = useRef<string>('')
  const configRef = useRef(config)

  useEffect(() => {
    configRef.current = config
  }, [config])

  const [devices, setDevices] = useState<CameraDeviceOption[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('')
  const [permission, setPermission] = useState<CameraPermission>(() =>
    typeof navigator !== 'undefined' && navigator.mediaDevices ? 'prompt' : 'unavailable'
  )
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle')
  const [paused, setPaused] = useState(false)
  const [wsConnected, setWsConnected] = useState(false)
  const [recordingActive, setRecordingActive] = useState(false)
  const [recordedFrames, setRecordedFrames] = useState(0)
  const [latestResult, setLatestResult] = useState<LiveFrameResult | null>(null)
  const [savedSummary, setSavedSummary] = useState<LiveSessionSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      setPermission('unavailable')
      return
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices()
      const cams = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
        }))
      setDevices(cams)
      if (cams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(cams[0].deviceId)
      }
    } catch {
      // Ignore enumeration failure before permission grant
    }
  }, [selectedDeviceId])

  useEffect(() => {
    refreshDevices()
  }, [refreshDevices])

  const sendControl = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload))
    }
  }, [])

  // Push live configuration changes immediately over WebSocket without resetting tracker
  useEffect(() => {
    sendControl({
      type: 'config',
      mode: config.mode,
      conf: config.conf,
      imgsz: config.imgsz,
      classes: config.classes,
      track_buffer: config.trackBuffer,
      match_thresh: config.matchThresh,
      show_boxes: config.showBoxes,
      show_labels: config.showLabels,
      show_ids: config.showIds,
      show_trails: config.showTrails,
    })
  }, [
    config.mode,
    config.conf,
    config.imgsz,
    config.classes,
    config.trackBuffer,
    config.matchThresh,
    config.showBoxes,
    config.showLabels,
    config.showIds,
    config.showTrails,
    sendControl,
  ])

  const cleanupHardwareAndSocket = useCallback((saveSession: boolean) => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    inFlightRef.current = false

    const ws = wsRef.current
    wsRef.current = null
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'finalize', save: saveSession }))
        } catch {
          ws.close()
        }
      } else {
        ws.close()
      }
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    setWsConnected(false)
    setRecordingActive(false)
    setPaused(false)
  }, [])

  const stopCamera = useCallback(
    (saveSession = true) => {
      cleanupHardwareAndSocket(saveSession)
      setCameraStatus('idle')
      setLatestResult(null)
    },
    [cleanupHardwareAndSocket]
  )

  useEffect(() => {
    return () => {
      cleanupHardwareAndSocket(true)
    }
  }, [cleanupHardwareAndSocket])

  const startCaptureLoop = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
    }
    if (!captureCanvasRef.current) {
      captureCanvasRef.current = document.createElement('canvas')
    }

    // Throttled ~9 FPS loop with single-frame in-flight backpressure for CPU efficiency
    timerRef.current = window.setInterval(() => {
      const video = videoRef.current
      const ws = wsRef.current
      if (!video || !ws || ws.readyState !== WebSocket.OPEN) return
      if (inFlightRef.current || video.readyState < 2 || video.videoWidth === 0) return

      const maxW = 720
      const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1
      const w = Math.max(2, Math.round(video.videoWidth * scale))
      const h = Math.max(2, Math.round(video.videoHeight * scale))

      const canvas = captureCanvasRef.current!
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, w, h)

      inFlightRef.current = true
      canvas.toBlob(
        (blob) => {
          if (!blob || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
            inFlightRef.current = false
            return
          }
          wsRef.current.send(blob)
        },
        'image/jpeg',
        0.78
      )
    }, 110)
  }, [])

  const startCamera = useCallback(
    async (overrideDeviceId?: string) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setPermission('unavailable')
        setCameraStatus('error')
        setError('Browser MediaDevices API is unavailable in this environment.')
        return
      }

      cleanupHardwareAndSocket(false)
      setError(null)
      setSavedSummary(null)
      setRecordedFrames(0)
      setLatestResult(null)
      setCameraStatus('requesting')

      const deviceId = overrideDeviceId ?? selectedDeviceId
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 960 }, height: { ideal: 540 } }
          : { width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false,
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints)
        streamRef.current = stream
        setPermission('granted')

        const videoTrack = stream.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.onended = () => {
            setError('Camera disconnected unexpectedly. Reconnect your device and retry.')
            setCameraStatus('error')
            cleanupHardwareAndSocket(false)
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
        }

        await refreshDevices()

        const sid =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `cam-${Date.now()}`
        sessionIdRef.current = sid

        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
        const ws = new WebSocket(`${wsProto}//${window.location.host}/api/v1/live/ws/${sid}`)
        ws.binaryType = 'arraybuffer'
        wsRef.current = ws

        ws.onopen = () => {
          setWsConnected(true)
          setCameraStatus('ready')
          const cfg = configRef.current
          ws.send(
            JSON.stringify({
              type: 'config',
              mode: cfg.mode,
              conf: cfg.conf,
              imgsz: cfg.imgsz,
              classes: cfg.classes,
              track_buffer: cfg.trackBuffer,
              match_thresh: cfg.matchThresh,
              show_boxes: cfg.showBoxes,
              show_labels: cfg.showLabels,
              show_ids: cfg.showIds,
              show_trails: cfg.showTrails,
            })
          )
          startCaptureLoop()
        }

        ws.onmessage = (ev) => {
          inFlightRef.current = false
          try {
            const msg = JSON.parse(String(ev.data))
            if (msg.type === 'frame_result') {
              const frameRes = msg as LiveFrameResult
              setLatestResult(frameRes)
              setRecordingActive(frameRes.recording.active)
              setRecordedFrames(frameRes.recording.recorded_frames)
            } else if (msg.type === 'recording_ack') {
              setRecordingActive(Boolean(msg.active))
              setRecordedFrames(Number(msg.recorded_frames ?? 0))
            } else if (msg.type === 'session_finalized') {
              if (msg.saved && msg.summary) {
                setSavedSummary(msg.summary as LiveSessionSummary)
                onSessionSaved?.()
              }
              ws.close()
            } else if (msg.type === 'error') {
              setError(String(msg.message || 'Backend frame processing error.'))
            }
          } catch {
            // Ignore malformed message
          }
        }

        ws.onerror = () => {
          inFlightRef.current = false
          setWsConnected(false)
          setError('WebSocket connection error while streaming to backend.')
        }

        ws.onclose = () => {
          inFlightRef.current = false
          setWsConnected(false)
        }
      } catch (err) {
        const mapped = mapMediaError(err)
        setPermission(mapped.denied ? 'denied' : permission)
        setCameraStatus('error')
        setError(mapped.message)
      }
    },
    [
      cleanupHardwareAndSocket,
      onSessionSaved,
      permission,
      refreshDevices,
      selectedDeviceId,
      startCaptureLoop,
    ]
  )

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev
      if (next) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current)
          timerRef.current = null
        }
        videoRef.current?.pause()
        setCameraStatus('paused')
      } else {
        videoRef.current?.play().catch(() => {})
        startCaptureLoop()
        setCameraStatus('ready')
      }
      return next
    })
  }, [startCaptureLoop])

  const resetTrackIds = useCallback(() => {
    sendControl({ type: 'reset_tracks' })
  }, [sendControl])

  const toggleRecording = useCallback(
    (enabled: boolean, outputFormat: 'mp4' | 'avi' = 'mp4') => {
      sendControl({ type: 'recording', enabled, output_format: outputFormat })
      setRecordingActive(enabled)
    },
    [sendControl]
  )

  const saveAndStopSession = useCallback(() => {
    stopCamera(true)
  }, [stopCamera])

  const captureSnapshotPng = useCallback(() => {
    const video = videoRef.current
    const overlay = overlayCanvasRef.current
    if (!video || video.videoWidth === 0) return

    const snap = document.createElement('canvas')
    snap.width = video.videoWidth
    snap.height = video.videoHeight
    const ctx = snap.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, snap.width, snap.height)
    if (overlay && overlay.width > 0 && overlay.height > 0) {
      ctx.drawImage(overlay, 0, 0, snap.width, snap.height)
    }

    const link = document.createElement('a')
    link.href = snap.toDataURL('image/png')
    link.download = `visiontrack_snapshot_${Date.now()}.png`
    link.click()
  }, [])

  return {
    videoRef,
    overlayCanvasRef,
    devices,
    selectedDeviceId,
    setSelectedDeviceId,
    permission,
    cameraStatus,
    paused,
    wsConnected,
    recordingActive,
    recordedFrames,
    latestResult,
    savedSummary,
    error,
    startCamera,
    stopCamera,
    saveAndStopSession,
    togglePause,
    resetTrackIds,
    toggleRecording,
    captureSnapshotPng,
    refreshDevices,
  }
}
