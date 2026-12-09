import { useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, Cpu, Search } from 'lucide-react'
import { HudCard } from '../components/HudCard'
import { extractApiError, loadModelByName } from '../services/api'
import type { ModelInfoResponse } from '../types/api'

interface ModelsPageProps {
  modelInfo: ModelInfoResponse | null
  onModelChanged: (updated: ModelInfoResponse) => void
}

export function ModelsPage({ modelInfo, onModelChanged }: ModelsPageProps) {
  const [showClasses, setShowClasses] = useState(true)
  const [search, setSearch] = useState('')
  const [loadingName, setLoadingName] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const filteredClasses = useMemo(() => {
    const list = modelInfo?.classes ?? []
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter((c) => c.name.toLowerCase().includes(q) || String(c.id) === q)
  }, [modelInfo, search])

  async function handleLoad(name: string) {
    setError(null)
    setMessage(null)
    setLoadingName(name)
    try {
      const updated = await loadModelByName(name)
      onModelChanged(updated)
      setMessage(`Successfully loaded ${updated.name} (${updated.class_count} classes).`)
    } catch (err) {
      setError(extractApiError(err))
    } finally {
      setLoadingName(null)
    }
  }

  return (
    <div className="space-y-5">
      {/* Primary Active Model Banner matching Screenshot 7 */}
      <HudCard corners="none">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="font-hud-mono inline-block rounded-full border border-emerald-700/70 bg-emerald-950/50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
              {modelInfo?.loaded ? 'Active Model' : 'Not Loaded'}
            </span>
            <h1 className="mt-2 text-xl font-bold text-white">
              {modelInfo?.name ?? 'yolo26n.pt'} / COCO-{modelInfo?.class_count ?? 80}
            </h1>
            <p className="font-hud-mono mt-1 text-xs text-[#7aa2b4]">
              Ultralytics Pretrained Weights &bull; {modelInfo?.class_count ?? 80} COCO Classes &bull;{' '}
              {modelInfo?.architecture ?? 'DetectionModel'} &bull;{' '}
              {(modelInfo?.device ?? 'cpu').toUpperCase()} &bull; {modelInfo?.file_location} (
              {modelInfo?.size_mb ?? 0} MB)
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowClasses((v) => !v)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-500"
          >
            {showClasses ? 'Hide' : 'View'} {modelInfo?.class_count ?? 80} Supported Classes
          </button>
        </div>

        {modelInfo?.load_error && (
          <div className="font-hud-mono mt-3 flex items-center gap-2 border border-red-800 bg-red-950/40 p-2.5 text-xs text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{modelInfo.load_error}</span>
          </div>
        )}
      </HudCard>

      {/* Local Model Weights Switcher */}
      <HudCard title="LOCAL WEIGHTS MODELS DIRECTORY" subtitle="SAFE VALIDATED LOADER">
        {message && (
          <div className="font-hud-mono mb-3 flex items-center gap-2 border border-[#00d8ff]/50 bg-[#00d8ff]/10 px-3 py-2 text-xs text-[#00d8ff]">
            <CheckCircle2 className="h-4 w-4" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="font-hud-mono mb-3 flex items-center gap-2 border border-red-800 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            <AlertCircle className="h-4 w-4" />
            <span>{error}</span>
          </div>
        )}

        {!modelInfo || modelInfo.available_models.length === 0 ? (
          <div className="font-hud-mono border border-dashed border-[#0e3a4a] bg-[#030b12] p-6 text-center text-xs text-[#648797]">
            NO .PT MODEL WEIGHTS FOUND IN MODELS/ DIRECTORY.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {modelInfo.available_models.map((item) => (
              <div
                key={item.name}
                className="flex items-center justify-between border border-[#0e3a4a] bg-[#030b12] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <Cpu className="h-4 w-4 text-[#00d8ff]" />
                  <div>
                    <div className="font-hud-mono text-xs font-bold text-white">{item.name}</div>
                    <div className="font-hud-mono text-[10px] text-[#648797]">
                      {item.size_mb} MB &bull; PyTorch Ultralytics Detection
                    </div>
                  </div>
                </div>

                {item.active ? (
                  <span className="font-hud-mono rounded border border-[#00d8ff]/60 bg-[#00d8ff]/15 px-2.5 py-1 text-[10px] font-semibold text-[#00d8ff] uppercase">
                    ACTIVE
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={loadingName === item.name}
                    onClick={() => handleLoad(item.name)}
                    className="font-hud-mono border border-[#0e3a4a] bg-[#05111a] px-3 py-1 text-[11px] text-[#22d3ee] uppercase hover:border-[#00d8ff]"
                  >
                    {loadingName === item.name ? 'LOADING...' : 'LOAD MODEL'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </HudCard>

      {showClasses && (
        <HudCard
          title="SUPPORTED OBJECT CLASSES"
          rightTag={
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#648797]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search class..."
                className="font-hud-mono w-full border border-[#0e3a4a] bg-[#02070d] py-1 pr-3 pl-8 text-xs text-white placeholder-[#648797] focus:border-[#00d8ff] focus:outline-none"
              />
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {filteredClasses.map((c) => (
              <div
                key={c.id}
                className="font-hud-mono flex items-center justify-between border border-[#0e3a4a] bg-[#030b12] px-2.5 py-1.5 text-[11px]"
              >
                <span className="truncate text-white uppercase">{c.name}</span>
                <span className="ml-2 text-[#2e8ba6]">#{c.id}</span>
              </div>
            ))}
          </div>
        </HudCard>
      )}
    </div>
  )
}
