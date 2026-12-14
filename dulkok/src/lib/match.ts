import type { PartnerId, PlaceVisit } from '../types'
import { otherPartner } from './constants'

export interface MatchBadgeInfo {
  emoji: string
  label: string
  className: string
}

/** 두 사람 모두 리뷰를 남겼을 때만 궁합 배지 */
export function getMatchBadge(visit: PlaceVisit): MatchBadgeInfo | null {
  const a = visit.reviews.partner_a
  const b = visit.reviews.partner_b
  if (!a || !b) return null
  if (a.rating >= 4.5 && b.rating >= 4.5 && a.revisitIntent === 'yes' && b.revisitIntent === 'yes') {
    return { emoji: '🏆', label: '우리의 인생 장소', className: 'bg-amber-tint text-amber-dark' }
  }
  const diff = Math.abs(a.rating - b.rating)
  if (diff <= 0.5) return { emoji: '💘', label: '취향 찰떡', className: 'bg-primary-tint text-primary-dark' }
  if (diff <= 1.5) return { emoji: '🫧', label: '소소한 온도차', className: 'bg-lilac-tint text-lilac' }
  return { emoji: '🔥', label: '극과 극 후기', className: 'bg-sage-tint text-sage' }
}

/** 작성된 리뷰들의 평균 별점 (없으면 null) */
export function averageRating(visit: PlaceVisit): number | null {
  const rs = Object.values(visit.reviews).filter(Boolean)
  if (rs.length === 0) return null
  return rs.reduce((s, r) => s + r!.rating, 0) / rs.length
}

export function bothWantRevisit(visit: PlaceVisit): boolean {
  return visit.reviews.partner_a?.revisitIntent === 'yes' && visit.reviews.partner_b?.revisitIntent === 'yes'
}

export function anyWantRevisit(visit: PlaceVisit): boolean {
  return visit.reviews.partner_a?.revisitIntent === 'yes' || visit.reviews.partner_b?.revisitIntent === 'yes'
}

/** 리뷰를 아직 안 쓴 파트너 (둘 다 썼으면 null, 둘 다 안 썼으면 둘 다) */
export function pendingPartners(visit: PlaceVisit): PartnerId[] {
  return (['partner_a', 'partner_b'] as PartnerId[]).filter((p) => !visit.reviews[p])
}

// ── 시크릿 후기: 내가 아직 안 썼으면 짝꿍 후기를 가린다. 짝꿍 후기가 새는 곳이 없게 화면·검색·통계·공유는 모두 maskVisit 결과를 쓴다

/** 화면 표시용 기록. sealedPartner 가 있으면 그 사람 후기가 가려진 상태 */
export type MaskedVisit = PlaceVisit & { sealedPartner?: PartnerId }

/** 짝꿍은 썼고 나는 아직 안 써서 짝꿍 후기를 가려야 하는지 */
export function isPartnerReviewHidden(visit: PlaceVisit, me: PartnerId, secretOn: boolean): boolean {
  return secretOn && !visit.reviews[me] && Boolean(visit.reviews[otherPartner(me)])
}

/** 가릴 게 있으면 짝꿍 후기를 뺀 사본을, 없으면 원본을 그대로 준다 (이미 가린 사본을 다시 넣어도 그대로) */
export function maskVisit(visit: PlaceVisit, me: PartnerId, secretOn: boolean): MaskedVisit {
  if (!isPartnerReviewHidden(visit, me, secretOn)) return visit
  const other = otherPartner(me)
  const reviews = { ...visit.reviews }
  delete reviews[other]
  return { ...visit, reviews, sealedPartner: other }
}
