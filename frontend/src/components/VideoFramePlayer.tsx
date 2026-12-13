import { useEffect, useState } from 'react'
import { Pause, Play, Radio, SkipBack, SkipForward } from 'lucide-react'
import { getFrameUrl } from '../services/api'

interface VideoFramePlayerProps {
  jobId: string
  totalFrames: number
  fps: number | null
  streamUrl: string | null
  title?: string
}

/**
 * Reliable browser video player supporting both live MJPEG playback (works with
 * OpenCV mp4v/XVID outputs without needing browser H.264 transcoding) and
 * frame-accurate Pause / Step / Scrub inspection.
 */
export function VideoFramePlayer({
  jobId,
  totalFrames,
  fps,
  streamUrl,
  title = 'PROCESSED OUTPUT',
}: VideoFramePlayerProps) {
  const safeTotal = Math.max(1, totalFrames)
  const [frameIndex, setFrameIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [useMjpeg, setUseMjpeg] = useState(false)

  useEffect(() => {
    setFrameIndex(0)
    setPlaying(false)
    setUseMjpeg(false)
  }, [jobId])

  useEffect(() => {
    if (!playing || useMjpeg) return
    const intervalMs = Math.max(40, Math.round(1000 / Math.min(25, fps || 15)))
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev + 1 >= safeTotal) {
          setPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [playing, useMjpeg, safeTotal, fps])

  return (
    <div className="border border-[#0e3a4a] bg-[#02070d]">
      <div className="flex items-center justify-between border-b border-[#0e3a4a] bg-[#041019] px-3 py-2">
        <span className="font-hud-mono text-[11px] tracking-[0.14em] text-[#22d3ee] uppercase">
          {title}
        </span>
        <div className="flex items-center gap-2">
          {streamUrl && (
            <button
              type="button"
              onClick={() => {
                setPlaying(false)
                setUseMjpeg((v) => !v)
              }}
              className={`font-hud-mono inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] tracking-[0.1em] uppercase transition ${
                useMjpeg
                  ? 'border-[#00d8ff] bg-[#00d8ff]/15 text-[#00d8ff]'
                  : 'border-[#0e3a4a] text-[#648797] hover:border-[#2e8ba6] hover:text-white'
              }`}
            >
              <Radio className="h-3 w-3" />
              {useMjpeg ? 'MJPEG STREAM' : 'FRAME SCRUBBER'}
            </button>
          )}
          <span className="font-hud-mono text-[11px] text-[#648797]">
            FRAME {frameIndex + 1} / {safeTotal}
          </span>
        </div>
      </div>

      <div className="relative flex min-h-[260px] items-center justify-center bg-black/70">
        <img
          src={useMjpeg && streamUrl ? streamUrl : getFrameUrl(jobId, frameIndex)}
          alt={`${title} frame ${frameIndex + 1}`}
          className="max-h-[420px] w-full object-contain"
        />
      </div>

      {!useMjpeg && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[#0e3a4a] bg-[#041019] px-3 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous frame"
              onClick={() => {
                setPlaying(false)
                setFrameIndex((i) => Math.max(0, i - 1))
              }}
              className="rounded border border-[#0e3a4a] bg-[#05111a] p-1.5 text-[#22d3ee] hover:border-[#00d8ff]"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={playing ? 'Pause playback' : 'Play frames'}
              onClick={() => {
                if (frameIndex >= safeTotal - 1) setFrameIndex(0)
                setPlaying((p) => !p)
              }}
              className="font-hud-mono inline-flex items-center gap-1.5 rounded border border-[#00d8ff]/70 bg-[#00d8ff]/15 px-3 py-1.5 text-[11px] font-semibold tracking-[0.1em] text-[#00d8ff] uppercase hover:bg-[#00d8ff]/25"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'PAUSE' : 'PLAY'}
            </button>
            <button
              type="button"
              aria-label="Next frame"
              onClick={() => {
                setPlaying(false)
                setFrameIndex((i) => Math.min(safeTotal - 1, i + 1))
              }}
              className="rounded border border-[#0e3a4a] bg-[#05111a] p-1.5 text-[#22d3ee] hover:border-[#00d8ff]"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={Math.max(0, safeTotal - 1)}
            value={frameIndex}
            onChange={(e) => {
              setPlaying(false)
              setFrameIndex(Number(e.target.value))
            }}
            aria-label="Frame timeline scrubber"
            className="h-1.5 flex-1 cursor-pointer accent-[#00d8ff]"
          />

          <span className="font-hud-mono text-[11px] text-[#648797]">
            {(fps || 0).toFixed(1)} FPS
          </span>
        </div>
      )}
    </div>
  )
}
