import { useEffect, useRef, useState } from 'react'
import { FileVideo, Image as ImageIcon, Trash2, UploadCloud, AlertCircle } from 'lucide-react'

export interface LocalVideoInfo {
  durationSec: number | null
  width: number | null
  height: number | null
}

interface MediaUploadZoneProps {
  mode: 'image' | 'video'
  file: File | null
  onFileSelect: (file: File | null) => void
  maxSizeMb: number
  disabled?: boolean
}

const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.bmp']
const VIDEO_EXTS = ['.mp4', '.avi', '.mov']

export function MediaUploadZone({
  mode,
  file,
  onFileSelect,
  maxSizeMb,
  disabled = false,
}: MediaUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [videoMeta, setVideoMeta] = useState<LocalVideoInfo | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  const allowedExts = mode === 'image' ? IMAGE_EXTS : VIDEO_EXTS
  const acceptAttr = allowedExts.join(',')

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null)
      setVideoMeta(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function handleCandidate(candidate: File | null) {
    setValidationError(null)
    if (!candidate) {
      onFileSelect(null)
      return
    }
    const lower = candidate.name.toLowerCase()
    const validExt = allowedExts.some((ext) => lower.endsWith(ext))
    if (!validExt) {
      setValidationError(
        `Unsupported ${mode} format. Allowed: ${allowedExts.join(', ').toUpperCase()}.`
      )
      return
    }
    if (candidate.size === 0) {
      setValidationError('Selected file is empty (0 bytes).')
      return
    }
    if (candidate.size > maxSizeMb * 1024 * 1024) {
      setValidationError(`File exceeds ${maxSizeMb} MB limit.`)
      return
    }
    onFileSelect(candidate)
  }

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept={acceptAttr}
        disabled={disabled}
        onChange={(e) => handleCandidate(e.target.files?.[0] ?? null)}
        className="hidden"
        data-testid="media-file-input"
      />

      {!file ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            if (!disabled) handleCandidate(e.dataTransfer.files?.[0] ?? null)
          }}
          className="flex w-full cursor-pointer flex-col items-center justify-center border border-dashed border-[#0e3a4a] bg-[#030b12] px-6 py-10 text-center transition hover:border-[#00d8ff] hover:bg-[#051420] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <UploadCloud className="mb-3 h-9 w-9 text-[#00d8ff]" />
          <p className="font-hud-mono text-xs font-semibold tracking-[0.14em] text-white uppercase">
            DROP {mode.toUpperCase()} OR CLICK TO BROWSE
          </p>
          <p className="font-hud-mono mt-1.5 text-[11px] text-[#648797]">
            SUPPORTED: {allowedExts.join(' ').toUpperCase()} &bull; MAX {maxSizeMb} MB
          </p>
        </button>
      ) : (
        <div className="border border-[#0e3a4a] bg-[#030b12]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0e3a4a] bg-[#041019] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              {mode === 'image' ? (
                <ImageIcon className="h-4 w-4 shrink-0 text-[#00d8ff]" />
              ) : (
                <FileVideo className="h-4 w-4 shrink-0 text-[#00d8ff]" />
              )}
              <span className="font-hud-mono truncate text-xs text-white">{file.name}</span>
              <span className="font-hud-mono shrink-0 text-[11px] text-[#648797]">
                ({(file.size / (1024 * 1024)).toFixed(2)} MB)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="font-hud-mono rounded border border-[#0e3a4a] px-2.5 py-1 text-[10px] tracking-[0.1em] text-[#22d3ee] uppercase hover:border-[#00d8ff]"
              >
                REPLACE
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (inputRef.current) inputRef.current.value = ''
                  handleCandidate(null)
                }}
                className="font-hud-mono inline-flex items-center gap-1 rounded border border-red-900/60 px-2.5 py-1 text-[10px] tracking-[0.1em] text-red-400 uppercase hover:border-red-500"
              >
                <Trash2 className="h-3 w-3" />
                REMOVE
              </button>
            </div>
          </div>

          {previewUrl && (
            <div className="flex max-h-[300px] items-center justify-center bg-black/60 p-2">
              {mode === 'image' ? (
                <img
                  src={previewUrl}
                  alt={file.name}
                  className="max-h-[280px] w-auto object-contain"
                />
              ) : (
                <video
                  src={previewUrl}
                  controls
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget
                    setVideoMeta({
                      durationSec: Number.isFinite(vid.duration)
                        ? Number(vid.duration.toFixed(2))
                        : null,
                      width: vid.videoWidth || null,
                      height: vid.videoHeight || null,
                    })
                  }}
                  className="max-h-[280px] w-full object-contain"
                />
              )}
            </div>
          )}

          {mode === 'video' && videoMeta && (
            <div className="font-hud-mono flex flex-wrap gap-4 border-t border-[#0e3a4a] px-3 py-2 text-[11px] text-[#648797]">
              <span>
                RESOLUTION:{' '}
                <strong className="text-white">
                  {videoMeta.width && videoMeta.height
                    ? `${videoMeta.width}x${videoMeta.height}`
                    : 'INSPECTED ON UPLOAD'}
                </strong>
              </span>
              <span>
                DURATION:{' '}
                <strong className="text-white">
                  {videoMeta.durationSec !== null ? `${videoMeta.durationSec}s` : 'DETECTING...'}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="font-hud-mono flex items-center gap-2 border border-red-800/80 bg-red-950/40 px-3 py-2 text-xs text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  )
}
