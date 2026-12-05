import { useEffect, useState, type ReactNode } from 'react'
import {
  Activity,
  BarChart3,
  Cpu,
  Crosshair,
  History,
  LayoutDashboard,
  Menu,
  RefreshCw,
  ScanSearch,
  Settings,
  X,
} from 'lucide-react'
import type { NavSection } from '../types/api'

interface HudLayoutProps {
  activeSection: NavSection
  onNavigate: (section: NavSection) => void
  onSync: () => void
  syncing: boolean
  backendConnected: boolean
  children: ReactNode
}

const NAV_ITEMS: Array<{
  id: NavSection
  label: string
  headerTitle: string
  icon: typeof LayoutDashboard
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    headerTitle: 'VISIONTRACK AI DASHBOARD',
    icon: LayoutDashboard,
  },
  {
    id: 'studio',
    label: 'Detection Studio',
    headerTitle: 'DETECTION STUDIO',
    icon: ScanSearch,
  },
  {
    id: 'tracking',
    label: 'Tracking Analysis',
    headerTitle: 'TRACKING ANALYSIS',
    icon: Crosshair,
  },
  {
    id: 'analytics',
    label: 'Analytics',
    headerTitle: 'ANALYTICS & INSIGHTS',
    icon: BarChart3,
  },
  {
    id: 'models',
    label: 'Model Registry',
    headerTitle: 'MODEL REGISTRY',
    icon: Cpu,
  },
  {
    id: 'history',
    label: 'History',
    headerTitle: 'PROCESSING HISTORY',
    icon: History,
  },
  {
    id: 'settings',
    label: 'Settings',
    headerTitle: 'PLATFORM SETTINGS',
    icon: Settings,
  },
]

function formatHudClock(date: Date): string {
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function HudLayout({
  activeSection,
  onNavigate,
  onSync,
  syncing,
  backendConnected,
  children,
}: HudLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [clockText, setClockText] = useState(() => formatHudClock(new Date()))

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatHudClock(new Date())), 1000)
    return () => window.clearInterval(id)
  }, [])

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0]

  return (
    <div className="hud-grid-bg flex min-h-screen text-[#e2f5fb]">
      {/* Left Sidebar Navigation (matching Screenshots 1 & 3) */}
      {sidebarOpen && (
        <aside
          aria-label="Primary navigation"
          className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-[#0e3a4a] bg-[#02080f]/95 lg:flex"
        >
          <div>
            {/* Brand Header */}
            <div className="border-b border-[#0e3a4a]/60 px-5 py-4">
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="flex items-center gap-3 text-left"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#00d8ff]/50 bg-[#051520] text-[#00d8ff]">
                  <Activity className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-hud-mono text-sm font-bold tracking-[0.2em] text-white uppercase">
                    VISIONTRACK
                  </div>
                  <div className="font-hud-mono text-[10px] tracking-[0.14em] text-[#2e8ba6] uppercase">
                    TACTICAL AI
                  </div>
                </div>
              </button>
            </div>

            {/* Vertical Navigation Links */}
            <nav className="space-y-1.5 px-3 py-5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`font-hud-mono flex w-full items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium tracking-[0.06em] transition ${
                      active
                        ? 'border-[#00d8ff]/60 bg-[#072233] text-[#00d8ff]'
                        : 'border-transparent text-[#8bb1c2] hover:border-[#0e3a4a] hover:bg-[#05111a] hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>

          {/* Sidebar Footer: Initialize Studio + Operator Status */}
          <div className="space-y-3 border-t border-[#0e3a4a]/60 p-4">
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="font-hud-mono flex w-full items-center justify-center gap-2 rounded-lg border border-[#0e3a4a] bg-[#041420] px-3 py-2 text-[11px] font-semibold tracking-[0.12em] text-[#00d8ff] uppercase transition hover:border-[#00d8ff]"
            >
              <span className="h-2 w-2 rounded-full bg-[#00d8ff]" />
              INITIALIZE STUDIO
            </button>
            <div className="font-hud-mono flex items-center justify-between text-[10px] tracking-[0.1em] uppercase">
              <span className="text-[#648797]">CPU ENGINE</span>
              <span className={backendConnected ? 'text-[#00d8ff]' : 'text-red-400'}>
                {backendConnected ? 'LINK ACTIVE' : 'OFFLINE'}
              </span>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Area + Top Status Header */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#0e3a4a] bg-[#02080f]/95 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            {/* Left: Sidebar Toggle + Current Section Title */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="hidden rounded border border-[#0e3a4a] bg-[#05111a] p-2 text-[#22d3ee] hover:border-[#00d8ff] lg:inline-flex"
                aria-label="Toggle sidebar"
              >
                <Menu className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="rounded border border-[#0e3a4a] bg-[#05111a] p-2 text-[#22d3ee] lg:hidden"
                aria-label="Toggle navigation"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>

              <div>
                <div className="font-hud-mono text-sm font-bold tracking-[0.18em] text-[#e2f5fb] uppercase">
                  {currentNav.headerTitle}
                </div>
                <div className="font-hud-mono text-[10px] tracking-[0.14em] text-[#2e8ba6] uppercase">
                  REAL-TIME DETECTION &amp; MULTI-OBJECT TRACKING HUD
                </div>
              </div>
            </div>

            {/* Right: System Status, Clock, SYNC, Operator Pill */}
            <div className="flex items-center gap-3">
              <div className="font-hud-mono hidden items-center gap-2 text-[11px] md:flex">
                <span className="tracking-[0.12em] text-[#2e8ba6] uppercase">SYSTEM STATUS</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold uppercase ${
                    backendConnected ? 'text-[#00d8ff]' : 'text-red-400'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      backendConnected ? 'bg-[#00d8ff]' : 'bg-red-500'
                    }`}
                  />
                  {backendConnected ? 'OPTIMAL' : 'OFFLINE'}
                </span>
                <span className="text-[#648797]">{clockText}</span>
              </div>

              <button
                type="button"
                onClick={onSync}
                disabled={syncing}
                className="font-hud-mono inline-flex items-center gap-1.5 rounded-md border border-[#0e3a4a] bg-[#05111a] px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] text-[#22d3ee] uppercase transition hover:border-[#00d8ff] hover:text-white disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
                SYNC
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileOpen && (
            <nav
              className="grid grid-cols-2 gap-1.5 border-t border-[#0e3a4a] bg-[#030b12] p-3 sm:grid-cols-4 lg:hidden"
              aria-label="Mobile navigation"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id)
                      setMobileOpen(false)
                    }}
                    className={`font-hud-mono flex items-center gap-2 rounded border px-3 py-2 text-[11px] tracking-[0.08em] uppercase ${
                      active
                        ? 'border-[#00d8ff] bg-[#00d8ff]/12 text-[#00d8ff]'
                        : 'border-[#0e3a4a] bg-[#05111a] text-[#9cb7c4]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                )
              })}
            </nav>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  )
}
