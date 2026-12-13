import { useEffect, type RefObject } from 'react'
import type { LiveFrameResult } from '../types/api'

interface LiveCameraCanvasProps {
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  result: LiveFrameResult | null
  showBoxes: boolean
  showLabels: boolean
  showIds: boolean
  showTrails: boolean
  active: boolean
  placeholderText: string
}

const PALETTE = [
  '#00d8ff',
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#ef4444',
]

function colorForKey(key: number): string {
  return PALETTE[Math.abs(key) % PALETTE.length]
}

/**
 * Renders live <video> webcam feed with an aligned transparent <canvas> overlay
 * for bounding boxes, labels, confidence scores, tracking IDs, and motion trails.
 */
export function LiveCameraCanvas({
  videoRef,
  canvasRef,
  result,
  showBoxes,
  showLabels,
  showIds,
  showTrails,
  active,
  placeholderText,
}: LiveCameraCanvasProps) {
  useEffect(() => {
    const canvas = canvasRef.current
    const video = videoRef.current
    if (!canvas || !video) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const targetW = result?.frame_width || video.videoWidth || 640
    const targetH = result?.frame_height || video.videoHeight || 480
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (!result || result.mode === 'preview') return

    // 1. Movement trails
    if (showTrails && result.mode === 'tracking' && result.trails) {
      for (const [tidStr, points] of Object.entries(result.trails)) {
        if (points.length < 2) continue
        const color = colorForKey(Number(tidStr))
        ctx.strokeStyle = color
        ctx.lineWidth = 2.5
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(points[0][0], points[0][1])
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i][0], points[i][1])
        }
        ctx.stroke()
      }
    }

    // 2. Bounding boxes, HUD corner accents, and label pills
    ctx.font = '600 12px ui-monospace, Consolas, monospace'
    for (const det of result.detections) {
      const [x1, y1, x2, y2] = det.bbox
      const key =
        result.mode === 'tracking' && showIds && det.track_id !== null
          ? det.track_id
          : det.class_id
      const color = colorForKey(key)

      if (showBoxes) {
        ctx.strokeStyle = color
        ctx.lineWidth = 2
        ctx.strokeRect(x1, y1, x2 - x1, y2 - y1)

        // Subtle white corner bracket highlights
        const cLen = Math.max(6, Math.min(14, (x2 - x1) / 5, (y2 - y1) / 5))
        ctx.strokeStyle = '#ffffff'
        ctx.beginPath()
        ctx.moveTo(x1, y1 + cLen)
        ctx.lineTo(x1, y1)
        ctx.lineTo(x1 + cLen, y1)
        ctx.stroke()
      }

      const parts: string[] = []
      if (result.mode === 'tracking' && showIds && det.track_id !== null) {
        parts.push(`#${det.track_id}`)
      }
      if (showLabels) {
        parts.push(`${det.class_name} ${(det.confidence * 100).toFixed(0)}%`)
      }

      if (parts.length > 0) {
        const text = parts.join(' ')
        const metrics = ctx.measureText(text)
        const padX = 6
        const boxW = metrics.width + padX * 2
        const boxH = 18
        const ly = Math.max(0, y1 - boxH)
        ctx.fillStyle = color
        ctx.fillRect(x1, ly, boxW, boxH)
        ctx.fillStyle = '#040a10'
        ctx.fillText(text, x1 + padX, ly + 13)
      }
    }
  }, [canvasRef, videoRef, result, showBoxes, showLabels, showIds, showTrails])

  return (
    <div className="relative flex min-h-[340px] items-center justify-center overflow-hidden border border-[#0e3a4a] bg-[#02060b]">
      <video
        ref={videoRef}
        playsInline
        muted
        className={`max-h-[460px] w-full object-contain ${active ? 'block' : 'hidden'}`}
      />
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute inset-0 m-auto max-h-[460px] max-w-full object-contain ${
          active ? 'block' : 'hidden'
        }`}
      />
      {!active && (
        <div className="font-hud-mono px-6 py-12 text-center text-xs text-[#648797]">
          {placeholderText}
        </div>
      )}
    </div>
  )
}
