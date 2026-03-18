import { Hand, HandFist, ThumbsUp } from 'lucide-react'
import type { GestureName } from '../../lib/gestures'

const gestures: { key: GestureName; label: string; Icon: React.FC<{ className?: string }> }[] = [
  { key: 'Open_Palm',   label: 'Speak',  Icon: Hand },
  { key: 'Closed_Fist', label: 'Cancel', Icon: HandFist },
  { key: 'Thumb_Up',    label: 'Skip',   Icon: ThumbsUp },
]

interface Props {
  current: GestureName
}

export default function GestureIndicator({ current }: Props) {
  return (
    <div className="flex gap-1.5">
      {gestures.map(({ key, label, Icon }) => {
        const active = current === key
        return (
          <div
            key={key}
            className={`flex flex-col items-center gap-1 px-2.5 py-2 rounded-lg border transition-all duration-200 ${
              active
                ? 'border-accent-cyan/30 bg-accent-cyan/8 text-accent-cyan glow-cyan scale-105'
                : 'border-white/5 text-white/15'
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[9px] uppercase tracking-wider font-medium">{label}</span>
          </div>
        )
      })}
    </div>
  )
}
