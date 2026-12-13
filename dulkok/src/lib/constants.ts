import type { PartnerId, PlaceCategory, RevisitIntent } from '../types'

export const PARTNER_IDS: PartnerId[] = ['partner_a', 'partner_b']

export function otherPartner(id: PartnerId): PartnerId {
  return id === 'partner_a' ? 'partner_b' : 'partner_a'
}

/** 파트너별 테마 클래스 (Tailwind가 인식하도록 문자열 그대로 둔다) */
export const PARTNER_THEME: Record<
  PartnerId,
  { text: string; bg: string; tint: string; border: string; ring: string; hex: string }
> = {
  partner_a: {
    text: 'text-primary',
    bg: 'bg-primary',
    tint: 'bg-primary-tint',
    border: 'border-primary',
    ring: 'ring-primary',
    hex: '#EC4E7D',
  },
  partner_b: {
    text: 'text-sage',
    bg: 'bg-sage',
    tint: 'bg-sage-tint',
    border: 'border-sage',
    ring: 'ring-sage',
    hex: '#4A8AD4',
  },
}

export const CATEGORIES: { id: PlaceCategory; label: string; emoji: string }[] = [
  { id: 'cafe', label: '카페', emoji: '☕' },
  { id: 'restaurant', label: '맛집', emoji: '🍝' },
  { id: 'bar', label: '술집', emoji: '🍷' },
  { id: 'exhibition', label: '전시/문화', emoji: '🖼️' },
  { id: 'outdoor', label: '산책/야외', emoji: '🌿' },
  { id: 'travel', label: '여행', emoji: '🧳' },
  { id: 'activity', label: '액티비티', emoji: '🎳' },
  { id: 'etc', label: '기타', emoji: '📍' },
]

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<
  PlaceCategory,
  (typeof CATEGORIES)[number]
>

export const REVISIT_INTENTS: { id: RevisitIntent; label: string; emoji: string; className: string }[] = [
  { id: 'yes', label: '또 갈래', emoji: '💗', className: 'text-primary-dark bg-primary-tint' },
  { id: 'maybe', label: '무난했어', emoji: '🙂', className: 'text-amber-dark bg-amber-tint' },
  { id: 'no', label: '한 번으로 충분', emoji: '🙅', className: 'text-ink-sub bg-lilac-tint' },
]

export const REVISIT_MAP = Object.fromEntries(REVISIT_INTENTS.map((r) => [r.id, r])) as Record<
  RevisitIntent,
  (typeof REVISIT_INTENTS)[number]
>

export const MOOD_TAGS = ['분위기맛집', '사진맛집', '웨이팅', '조용한', '비오는날', '가성비', '기념일', '야경', '반려견동반', '노포']

export const AVATAR_EMOJIS = ['🐻', '🐰', '🐱', '🐶', '🦊', '🐼', '🐧', '🐥', '🦁', '🐨', '🐹', '🐸']

export const MAX_PHOTOS = 5
export const MAX_COMMENT = 200
