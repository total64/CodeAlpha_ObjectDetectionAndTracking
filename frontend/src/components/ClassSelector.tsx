import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { ClassItem } from '../types/api'

interface ClassSelectorProps {
  classes: ClassItem[]
  selectedIds: number[]
  onChange: (ids: number[]) => void
}

export function ClassSelector({ classes, selectedIds, onChange }: ClassSelectorProps) {
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return classes
    return classes.filter((c) => c.name.toLowerCase().includes(q) || String(c.id) === q)
  }, [classes, query])

  function toggle(id: number) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-hud-mono text-[11px] tracking-[0.1em] text-[#2e8ba6] uppercase">
          TARGET CLASSES ({selectedIds.length === 0 ? 'ALL 80' : `${selectedIds.length} SELECTED`})
        </span>
        {selectedIds.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            className="font-hud-mono inline-flex items-center gap-1 text-[10px] text-[#00d8ff] hover:underline"
          >
            <X className="h-3 w-3" /> CLEAR
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#648797]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter classes (e.g. person, car)..."
          className="font-hud-mono w-full border border-[#0e3a4a] bg-[#02070d] py-1.5 pr-3 pl-8 text-xs text-white placeholder-[#648797] focus:border-[#00d8ff] focus:outline-none"
        />
      </div>

      <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto border border-[#0e3a4a] bg-[#02070d] p-2">
        {filtered.length === 0 ? (
          <span className="font-hud-mono text-[11px] text-[#648797]">No matching classes.</span>
        ) : (
          filtered.map((cls) => {
            const active = selectedIds.includes(cls.id)
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => toggle(cls.id)}
                className={`font-hud-mono rounded border px-2 py-0.5 text-[10px] tracking-wide uppercase transition ${
                  active
                    ? 'border-[#00d8ff] bg-[#00d8ff]/20 text-[#00d8ff]'
                    : 'border-[#0e3a4a] bg-[#05111a] text-[#9cb7c4] hover:border-[#2e8ba6] hover:text-white'
                }`}
              >
                {cls.name}
              </button>
            )
          })
        )}
      </div>
    </div>
  )
}
