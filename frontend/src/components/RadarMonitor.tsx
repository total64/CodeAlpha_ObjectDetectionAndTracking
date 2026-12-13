interface RadarMonitorProps {
  active: boolean
  statusLabel: string
  activeJobsCount: number
}

/**
 * Concentric HUD radar scope & 6-bar equalizer matching PERIMETER // LIVE MONITOR.
 */
export function RadarMonitor({ active, statusLabel, activeJobsCount }: RadarMonitorProps) {
  return (
    <div className="flex flex-col items-center justify-center py-3">
      <div className="relative flex h-52 w-52 items-center justify-center">
        {/* Outer dashed ring */}
        <div className="absolute inset-0 rounded-full border border-dashed border-[#0e3a4a]" />
        {/* Middle concentric ring */}
        <div className="absolute inset-5 rounded-full border border-[#0e3a4a]/80" />
        {/* Crosshair lines */}
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#0e3a4a]/60" />
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#0e3a4a]/60" />

        {/* Radar blip */}
        <div
          className={`absolute top-6 right-10 h-2.5 w-2.5 rounded-full bg-[#00d8ff] ${
            active ? 'animate-ping' : 'opacity-70'
          }`}
        />
        <div className="absolute top-6 right-10 h-2.5 w-2.5 rounded-full bg-[#00d8ff]" />

        {/* Inner cyan core ring */}
        <div
          className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 ${
            active ? 'border-[#00d8ff] animate-pulse' : 'border-[#00d8ff]/70'
          } bg-[#02080e]`}
        >
          <div className="flex h-14 w-16 flex-col items-center justify-center border border-dashed border-[#2e8ba6]/70 bg-[#041019] px-2">
            <span className="font-hud-mono text-[10px] tracking-[0.14em] text-[#2e8ba6] uppercase">
              CORE
            </span>
            <span className="font-hud-mono text-xs font-bold tracking-[0.12em] text-[#00d8ff] uppercase">
              {activeJobsCount > 0 ? 'RUNNING' : active ? 'ACTIVE' : 'OFFLINE'}
            </span>
          </div>
        </div>
      </div>

      {/* 6-bar cyan equalizer */}
      <div className="mt-4 flex h-5 items-end justify-center gap-1.5" aria-hidden="true">
        {[40, 80, 55, 95, 65, 45].map((height, idx) => (
          <span
            key={idx}
            className={`w-1 rounded-xs bg-[#00d8ff] transition-all ${
              activeJobsCount > 0 ? 'animate-pulse' : 'opacity-75'
            }`}
            style={{ height: `${height}%` }}
          />
        ))}
      </div>

      {/* Status pill */}
      <div className="font-hud-mono mt-3 rounded-full border border-[#0e3a4a] bg-[#030b12] px-4 py-1.5 text-center text-[11px] tracking-[0.14em] text-[#22d3ee] uppercase">
        {statusLabel}
      </div>
    </div>
  )
}
