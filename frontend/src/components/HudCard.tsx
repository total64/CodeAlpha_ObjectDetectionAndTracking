import type { ReactNode } from 'react'

interface HudCardProps {
  title?: string
  subtitle?: string
  rightTag?: ReactNode
  children: ReactNode
  className?: string
  corners?: 'diagonal' | 'all' | 'none'
}

/**
 * Corner-bracketed tactical HUD panel matching the reference Gemini Canvas UI:
 * #05111A surface, 1px #0E3A4A border, crisp white L-shaped corner brackets.
 */
export function HudCard({
  title,
  subtitle,
  rightTag,
  children,
  className = '',
  corners = 'diagonal',
}: HudCardProps) {
  return (
    <section
      className={`relative border border-[#0e3a4a] bg-[#05111a]/95 p-4 sm:p-5 ${className}`}
    >
      {corners !== 'none' && (
        <>
          <span className="pointer-events-none absolute -top-[1px] -left-[1px] h-2.5 w-2.5 border-t-2 border-l-2 border-white" />
          <span className="pointer-events-none absolute -right-[1px] -bottom-[1px] h-2.5 w-2.5 border-r-2 border-b-2 border-white" />
          {corners === 'all' && (
            <>
              <span className="pointer-events-none absolute -top-[1px] -right-[1px] h-2.5 w-2.5 border-t-2 border-r-2 border-white" />
              <span className="pointer-events-none absolute -bottom-[1px] -left-[1px] h-2.5 w-2.5 border-b-2 border-l-2 border-white" />
            </>
          )}
        </>
      )}

      {(title || subtitle || rightTag) && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 className="font-hud-mono truncate text-xs font-semibold tracking-[0.16em] text-[#2e8ba6] uppercase">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="font-hud-mono mt-0.5 truncate text-[11px] tracking-[0.1em] text-[#648797] uppercase">
                {subtitle}
              </p>
            )}
          </div>
          {rightTag && <div className="shrink-0">{rightTag}</div>}
        </header>
      )}

      {children}
    </section>
  )
}
