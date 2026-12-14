import { ChevronLeft } from 'lucide-react'
import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { AVATAR_EMOJIS, PARTNER_THEME, REVISIT_MAP } from '../lib/constants'
import { getMatchBadge } from '../lib/match'
import type { Partner, PartnerId, PlaceVisit, RevisitIntent } from '../types'

/** 화면 상단 바. back=true면 뒤로가기 버튼 */
export function TopBar({ title, back, right }: { title?: ReactNode; back?: boolean; right?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line/70 bg-paper/90 px-4 backdrop-blur">
      {back && (
        <button
          type="button"
          aria-label="뒤로"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          className="squish -ml-2 grid size-9 place-items-center rounded-full text-ink hover:bg-primary-tint"
        >
          <ChevronLeft size={22} />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate font-serif text-[21px] text-ink">{title}</h1>
      {right}
    </header>
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-line bg-surface shadow-card ${className}`}>{children}</div>
}

export function EmptyState({
  emoji,
  title,
  description,
  action,
}: {
  emoji: string
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="relative mb-4">
        <span className="absolute -top-2 -right-4 text-lg animate-heartbeat">💗</span>
        <div className="grid size-24 place-items-center rounded-full bg-primary-tint text-5xl animate-float">{emoji}</div>
      </div>
      <p className="font-serif text-xl text-ink">{title}</p>
      {description && <p className="mt-1 text-sm text-ink-sub">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

/** 선택 가능한 칩 */
export function Chip({
  active,
  onClick,
  children,
}: {
  active?: boolean
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`squish min-h-9 shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-bold whitespace-nowrap transition-colors ${
        active
          ? 'border-primary bg-primary text-white shadow-pop'
          : 'border-line bg-surface text-ink-sub hover:border-primary-soft hover:text-primary-dark'
      }`}
    >
      {children}
    </button>
  )
}

export function PartnerAvatar({ partner, size = 28 }: { partner: Partner; size?: number }) {
  const theme = PARTNER_THEME[partner.id]
  return (
    <span
      className={`inline-grid shrink-0 place-items-center rounded-full ring-2 ring-offset-2 ring-offset-surface ${theme.ring} ${theme.tint}`}
      style={{ width: size, height: size, fontSize: size * 0.58 }}
      aria-label={partner.name}
    >
      {partner.avatarEmoji}
    </span>
  )
}

/** 두 사람 아바타 사이에 두근거리는 하트 */
export function CoupleHearts({ a, b, size = 40 }: { a: Partner; b: Partner; size?: number }) {
  return (
    <span className="inline-flex items-center">
      <PartnerAvatar partner={a} size={size} />
      <span className="z-10 -mx-1.5 grid place-items-center animate-heartbeat" style={{ fontSize: size * 0.5 }}>
        💗
      </span>
      <PartnerAvatar partner={b} size={size} />
    </span>
  )
}

/**
 * 내 이모지 고르기 6칸 격자 (정보 탭·온보딩 공용).
 * card = 둥근 네모 + 커플 색 테두리(정보 탭), round = 동그라미(온보딩). 둘 다 화면 읽기용 이름·눌림 상태를 단다.
 */
export function EmojiPicker({
  value,
  onChange,
  variant = 'card',
  partner = 'partner_a',
}: {
  value: string
  onChange: (emoji: string) => void
  variant?: 'card' | 'round'
  partner?: PartnerId
}) {
  const theme = PARTNER_THEME[partner]
  return (
    <div className={`grid grid-cols-6 ${variant === 'card' ? 'gap-1.5' : 'gap-1'}`}>
      {AVATAR_EMOJIS.map((emoji) => {
        const active = emoji === value
        const look =
          variant === 'card'
            ? `h-10 rounded-2xl border text-xl ${
                active
                  ? `${theme.border} ${theme.tint} ring-2 ${theme.ring}`
                  : 'border-line bg-paper/70 hover:border-primary-soft'
              }`
            : `aspect-square rounded-full text-2xl transition-colors ${
                active ? 'bg-primary-tint ring-2 ring-primary' : 'hover:bg-line/50'
              }`
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => onChange(emoji)}
            aria-label={`${emoji} 선택`}
            aria-pressed={active}
            className={`squish grid place-items-center ${look}`}
          >
            {emoji}
          </button>
        )
      })}
    </div>
  )
}

export function RevisitBadge({ intent }: { intent: RevisitIntent }) {
  const r = REVISIT_MAP[intent]
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${r.className}`}>
      {r.emoji} {r.label}
    </span>
  )
}

export function MatchBadge({ visit, animate }: { visit: PlaceVisit; animate?: boolean }) {
  const b = getMatchBadge(visit)
  if (!b) return null
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${b.className} ${
        animate ? 'animate-pop-in' : ''
      }`}
    >
      {b.emoji} {b.label}
    </span>
  )
}

export function PrimaryButton({
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`squish rounded-full bg-primary px-5 py-3.5 text-[15px] font-bold text-white shadow-pop transition-colors hover:bg-primary-dark disabled:opacity-40 disabled:shadow-none ${className}`}
    >
      {children}
    </button>
  )
}

/** PrimaryButton 과 같은 모양의 링크용 클래스 (a 안에 button 을 넣지 않으려고) */
export const primaryLinkClass =
  'squish inline-flex items-center justify-center rounded-full bg-primary px-5 py-3.5 text-[15px] font-bold text-white shadow-pop transition-colors hover:bg-primary-dark'

const BURST = ['💗', '💕', '💖', '🩷', '💞', '✨']

/** 하트 뿅뿅. trigger 값이 바뀔 때마다 하트가 위로 날아오른다 (부모는 position: relative) */
export function HeartBurst({ trigger }: { trigger: number }) {
  const [hearts, setHearts] = useState<{ id: number; emoji: string; dx: number; rot: number; left: number; delay: number }[]>([])
  useEffect(() => {
    if (!trigger) return
    const batch = Array.from({ length: 8 }, (_, i) => ({
      id: trigger * 100 + i,
      emoji: BURST[i % BURST.length],
      dx: Math.round((Math.random() - 0.5) * 120),
      rot: Math.round((Math.random() - 0.5) * 60),
      left: 50 + Math.round((Math.random() - 0.5) * 30),
      delay: i * 40,
    }))
    setHearts(batch)
    const t = setTimeout(() => setHearts([]), 1400)
    return () => clearTimeout(t)
  }, [trigger])
  if (!hearts.length) return null
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 overflow-visible">
      {hearts.map((h) => (
        <span
          key={h.id}
          className="heart-fly absolute bottom-1/2 text-xl"
          style={
            {
              left: `${h.left}%`,
              animationDelay: `${h.delay}ms`,
              '--dx': `${h.dx}px`,
              '--rot': `${h.rot}deg`,
            } as CSSProperties
          }
        >
          {h.emoji}
        </span>
      ))}
    </span>
  )
}
