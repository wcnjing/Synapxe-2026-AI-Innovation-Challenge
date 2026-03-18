import { useEffect, useRef } from 'react'

interface VitalCardProps {
  label: string
  value: string | number | null
  unit: string
  color: 'cyan' | 'green' | 'amber' | 'red'
  size?: 'sm' | 'lg'
  status?: 'normal' | 'warning' | 'critical'
  decimals?: number
}

const colorMap = {
  cyan:  { text: 'text-accent-cyan',  border: 'border-accent-cyan/20',  bg: 'bg-accent-cyan/5',  glow: 'glow-cyan' },
  green: { text: 'text-accent-green', border: 'border-accent-green/20', bg: 'bg-accent-green/5', glow: 'glow-green' },
  amber: { text: 'text-accent-amber', border: 'border-accent-amber/20', bg: 'bg-accent-amber/5', glow: 'glow-amber' },
  red:   { text: 'text-accent-red',   border: 'border-accent-red/20',   bg: 'bg-accent-red/5',   glow: 'glow-red' },
}

const statusBarColor = {
  normal:   { bar: 'bg-accent-green/50',  label: 'text-accent-green', text: 'Normal' },
  warning:  { bar: 'bg-accent-amber',     label: 'text-accent-amber', text: 'Elevated' },
  critical: { bar: 'bg-accent-red',       label: 'text-accent-red',   text: 'Critical' },
}

export default function VitalCard({ label, value, unit, color, size = 'lg', status, decimals = 0 }: VitalCardProps) {
  const isLarge = size === 'lg'
  const c = colorMap[color]
  const prevRef = useRef<string | null>(null)
  const keyRef = useRef(0)

  const display =
    value === null
      ? '—'
      : typeof value === 'number'
      ? value.toFixed(decimals)
      : value

  // Bump key when value changes to re-trigger animation
  if (display !== prevRef.current) {
    prevRef.current = display
    keyRef.current += 1
  }

  const isCritical = status === 'critical'
  const isWarning  = status === 'warning'

  return (
    <div className={`
      relative border rounded-xl overflow-hidden transition-all duration-300
      ${c.border} ${c.bg}
      ${isCritical ? `${c.glow} animate-border-pulse` : ''}
    `}>
      {/* Status bar — thin strip at top */}
      {status && (
        <div className={`h-0.5 w-full ${isCritical ? 'bg-accent-red' : isWarning ? 'bg-accent-amber' : 'bg-accent-green/40'}`} />
      )}

      <div className="p-4">
        <p className="text-xs text-white/40 uppercase tracking-widest mb-2">{label}</p>
        <div className="flex items-end gap-1.5">
          <span
            key={keyRef.current}
            className={`font-mono font-medium ${isLarge ? 'text-4xl' : 'text-2xl'} ${c.text} ${display !== '—' ? 'animate-number-pop' : ''}`}
          >
            {display}
          </span>
          <span className="text-white/35 text-sm mb-0.5">{unit}</span>
        </div>

        {status && status !== 'normal' && (
          <div className={`flex items-center gap-1 mt-2`}>
            <div className={`w-1.5 h-1.5 rounded-full ${isCritical ? 'bg-accent-red animate-pulse' : 'bg-accent-amber'}`} />
            <span className={`text-xs ${statusBarColor[status].label}`}>
              {statusBarColor[status].text}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
