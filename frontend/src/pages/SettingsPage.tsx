import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react'
import { HudCard } from '../components/HudCard'
import { extractApiError, resetSettings, updateSettings } from '../services/api'
import type { AppSettings } from '../types/api'

interface SettingsPageProps {
  settings: AppSettings | null
  onSettingsUpdated: (updated: AppSettings) => void
}

type SettingsTab = 'general' | 'inference' | 'tracking' | 'overlays'

export function SettingsPage({ settings, onSettingsUpdated }: SettingsPageProps) {
  const [tab, setTab] = useState<SettingsTab>('general')
  const [form, setForm] = useState<AppSettings | null>(settings)
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setForm(settings)
  }, [settings])

  if (!form) {
    return (
      <HudCard title="PLATFORM SETTINGS">
        <div className="font-hud-mono text-xs text-[#648797]">Loading configuration...</div>
      </HudCard>
    )
  }

  async function handleSave() {
    if (!form) return
    setSaving(true)
    setStatusMsg(null)
    setError(null)
    try {
      const updated = await updateSettings(form)
      setForm(updated)
      onSettingsUpdated(updated)
      setStatusMsg('Settings persisted to SQLite successfully.')
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setSaving(false)
    }
  }

  async function handleResetConfirm() {
    setSaving(true)
    setStatusMsg(null)
    setError(null)
    try {
      const defaults = await resetSettings()
      setForm(defaults)
      onSettingsUpdated(defaults)
      setConfirmReset(false)
      setStatusMsg('Settings restored to factory defaults.')
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="font-hud-mono flex items-center gap-2 border border-[#00d8ff]/60 bg-[#00d8ff]/10 px-4 py-2.5 text-xs text-[#00d8ff]">
          <CheckCircle2 className="h-4 w-4" />
          <span>{statusMsg}</span>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="font-hud-mono flex items-center gap-2 border border-red-800 bg-red-950/40 px-4 py-2.5 text-xs text-red-300"
        >
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {/* Split Category + Settings Panel matching Screenshot 8 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <HudCard corners="none">
            <div className="space-y-1">
              {(
                [
                  ['general', 'General & Storage'],
                  ['inference', 'Detection Defaults'],
                  ['tracking', 'Tracking & ByteTrack'],
                  ['overlays', 'Overlay Preferences'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`font-hud-mono block w-full rounded-lg px-3.5 py-2.5 text-left text-xs transition ${
                    tab === id
                      ? 'bg-[#082436] font-semibold text-[#00d8ff]'
                      : 'text-[#8bb1c2] hover:bg-[#051520] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </HudCard>
        </div>

        <div className="lg:col-span-9">
          <HudCard corners="none">
            {tab === 'general' && (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-white">General &amp; Output Storage</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="font-hud-mono mb-1.5 block text-xs text-[#8bb1c2]">
                      Output Directory
                    </label>
                    <input
                      type="text"
                      value={form.output_directory}
                      onChange={(e) => setForm({ ...form, output_directory: e.target.value })}
                      className="font-hud-mono w-full rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="font-hud-mono mb-1.5 block text-xs text-[#8bb1c2]">
                      Default Video Format
                    </label>
                    <select
                      value={form.output_video_format}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          output_video_format: e.target.value as 'mp4' | 'avi',
                        })
                      }
                      className="font-hud-mono w-full rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3 py-2 text-xs text-white"
                    >
                      <option value="mp4">MP4</option>
                      <option value="avi">AVI</option>
                    </select>
                  </div>
                </div>
                <label className="font-hud-mono flex cursor-pointer items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3.5 py-2.5 text-xs text-[#cde8f2]">
                  <span>Automatically Save Processed Outputs</span>
                  <input
                    type="checkbox"
                    checked={form.auto_save}
                    onChange={(e) => setForm({ ...form, auto_save: e.target.checked })}
                    className="accent-[#00d8ff]"
                  />
                </label>
                <label className="font-hud-mono flex cursor-pointer items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3.5 py-2.5 text-xs text-[#cde8f2]">
                  <span>Allow Output Overwrite</span>
                  <input
                    type="checkbox"
                    checked={form.allow_overwrite}
                    onChange={(e) => setForm({ ...form, allow_overwrite: e.target.checked })}
                    className="accent-[#00d8ff]"
                  />
                </label>
              </div>
            )}

            {tab === 'inference' && (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-white">Detection Defaults (YOLO26n)</h2>
                <div>
                  <div className="font-hud-mono mb-1.5 flex justify-between text-xs">
                    <span className="text-[#8bb1c2]">Default Confidence Threshold</span>
                    <span className="font-bold text-[#00d8ff]">
                      {form.default_confidence.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.05}
                    value={form.default_confidence}
                    onChange={(e) =>
                      setForm({ ...form, default_confidence: Number(e.target.value) })
                    }
                    className="w-full accent-[#00d8ff]"
                  />
                </div>
                <div>
                  <label className="font-hud-mono mb-1.5 block text-xs text-[#8bb1c2]">
                    Default Image Resolution
                  </label>
                  <select
                    value={form.default_image_size}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        default_image_size: Number(e.target.value) as AppSettings['default_image_size'],
                      })
                    }
                    className="font-hud-mono w-full rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3 py-2 text-xs text-white"
                  >
                    {[320, 480, 640, 800, 960].map((s) => (
                      <option key={s} value={s}>
                        {s}px
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {tab === 'tracking' && (
              <div className="space-y-4">
                <h2 className="text-base font-bold text-white">Tracking Defaults (ByteTrack)</h2>
                <div>
                  <div className="font-hud-mono mb-1.5 flex justify-between text-xs">
                    <span className="text-[#8bb1c2]">Default Track Buffer (Frames)</span>
                    <span className="font-bold text-[#00d8ff]">{form.default_track_buffer}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={120}
                    step={5}
                    value={form.default_track_buffer}
                    onChange={(e) =>
                      setForm({ ...form, default_track_buffer: Number(e.target.value) })
                    }
                    className="w-full accent-[#00d8ff]"
                  />
                </div>
                <div>
                  <div className="font-hud-mono mb-1.5 flex justify-between text-xs">
                    <span className="text-[#8bb1c2]">Default Match Threshold</span>
                    <span className="font-bold text-[#00d8ff]">
                      {form.default_match_thresh.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={0.95}
                    step={0.05}
                    value={form.default_match_thresh}
                    onChange={(e) =>
                      setForm({ ...form, default_match_thresh: Number(e.target.value) })
                    }
                    className="w-full accent-[#00d8ff]"
                  />
                </div>
              </div>
            )}

            {tab === 'overlays' && (
              <div className="space-y-3">
                <h2 className="text-base font-bold text-white">Visualization Overlays</h2>
                {(
                  [
                    ['Show Bounding Boxes', 'show_boxes'],
                    ['Show Class Labels & Confidence', 'show_labels'],
                    ['Show Tracking Trails', 'show_trails'],
                  ] as const
                ).map(([label, key]) => (
                  <label
                    key={key}
                    className="font-hud-mono flex cursor-pointer items-center justify-between rounded-lg border border-[#0e3a4a] bg-[#02070d] px-3.5 py-2.5 text-xs text-[#cde8f2]"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={form[key]}
                      onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                      className="accent-[#00d8ff]"
                    />
                  </label>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#0e3a4a] pt-4">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="font-hud-mono inline-flex items-center gap-1.5 rounded-lg border border-[#0e3a4a] bg-[#030b12] px-4 py-2 text-xs text-[#9cb7c4] uppercase hover:border-amber-500 hover:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> RESET TO DEFAULTS
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="font-hud-mono text-xs text-amber-300">
                    CONFIRM RESET TO DEFAULTS?
                  </span>
                  <button
                    type="button"
                    onClick={handleResetConfirm}
                    disabled={saving}
                    className="font-hud-mono rounded border border-amber-500 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-300 uppercase"
                  >
                    CONFIRM
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="font-hud-mono rounded border border-[#0e3a4a] px-3 py-1.5 text-xs text-[#9cb7c4] uppercase"
                  >
                    CANCEL
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="rounded-lg bg-[#00c8e8] px-5 py-2 text-xs font-bold text-[#02080f] transition hover:bg-[#22d3ee] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </HudCard>
        </div>
      </div>
    </div>
  )
}
