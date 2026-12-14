import { PARTNER_IDS } from './constants'
import { bothWantRevisit } from './match'
import type { PartnerId, PartnerReview, PlaceCategory, PlaceVisit, RevisitIntent } from '../types'

export interface PartnerStats {
  partnerId: PartnerId
  reviewCount: number
  avgRating: number | null
  revisitYesCount: number
  revisitYesRatio: number | null
  personaLabel: string
}

export interface CoupleStats {
  totalVisits: number
  totalPhotos: number
  topCategory: { category: PlaceCategory; count: number } | null
  bothRevisitCount: number
  partners: Record<PartnerId, PartnerStats>
}

export function getRatingPersona(avgRating: number | null): string {
  if (avgRating === null) return '아직 첫 후기를 기다려요'
  if (avgRating >= 4.3) return '웬만하면 행복한 긍정왕'
  if (avgRating >= 3.6) return '솔직담백 밸런스형'
  return '냉철한 디테일 감별사'
}

export function computeCoupleStats(visits: PlaceVisit[], totalPhotos?: number): CoupleStats {
  const categoryCounts = new Map<PlaceCategory, number>()
  let photoSum = 0
  let bothRevisitCount = 0

  for (const v of visits) {
    categoryCounts.set(v.category, (categoryCounts.get(v.category) ?? 0) + 1)
    photoSum += v.photoIds.length
    if (bothWantRevisit(v)) bothRevisitCount += 1
  }

  let topCategory: CoupleStats['topCategory'] = null
  for (const [category, count] of categoryCounts.entries()) {
    if (!topCategory || count > topCategory.count) {
      topCategory = { category, count }
    }
  }

  const partners = {} as Record<PartnerId, PartnerStats>
  for (const pid of PARTNER_IDS) {
    let reviewCount = 0
    let ratingSum = 0
    let revisitYesCount = 0

    for (const v of visits) {
      const r = v.reviews[pid]
      if (!r) continue
      reviewCount += 1
      ratingSum += r.rating
      if (r.revisitIntent === 'yes') revisitYesCount += 1
    }

    const avgRating = reviewCount > 0 ? ratingSum / reviewCount : null
    const revisitYesRatio = reviewCount > 0 ? Math.round((revisitYesCount / reviewCount) * 100) : null

    partners[pid] = {
      partnerId: pid,
      reviewCount,
      avgRating,
      revisitYesCount,
      revisitYesRatio,
      personaLabel: getRatingPersona(avgRating),
    }
  }

  return {
    totalVisits: visits.length,
    totalPhotos: totalPhotos ?? photoSum,
    topCategory,
    bothRevisitCount,
    partners,
  }
}

export interface RegionGroup {
  region: string
  visits: PlaceVisit[]
}

/** 방문 기록을 동네별로 묶어 방문 수가 많은 순, 동률이면 가나다순으로 정렬한다. */
export function groupVisitsByRegion(visits: PlaceVisit[]): RegionGroup[] {
  const map = new Map<string, PlaceVisit[]>()
  for (const v of visits) {
    const key = v.region.trim() || '기타 동네'
    const list = map.get(key)
    if (list) list.push(v)
    else map.set(key, [v])
  }

  return Array.from(map.entries())
    .map(([region, list]) => ({ region, visits: list }))
    .sort((a, b) => b.visits.length - a.visits.length || a.region.localeCompare(b.region, 'ko'))
}

// ── 입맛 싱크로율: 둘 다 후기를 남긴 곳만 비교한다 (한 명만 쓴 후기는 들어가지 않아 시크릿 후기도 새지 않는다)

/** 싱크로율을 보여 주는 최소 장소 수 */
export const TASTE_SYNC_MIN = 3

const REVISIT_RANK: Record<RevisitIntent, number> = { yes: 2, maybe: 1, no: 0 }

export interface TasteSyncPlace {
  visit: PlaceVisit
  score: number // 0 ~ 1
}

export interface TasteSyncStats {
  pairedCount: number
  /** 0 ~ 100. pairedCount < TASTE_SYNC_MIN 이면 null */
  percent: number | null
  tier: string | null
  mostAligned: TasteSyncPlace | null
  /** 가장 의견이 갈린 곳. 모든 곳이 거의 똑같으면(최저 0.95 이상) null */
  mostDivergent: TasteSyncPlace | null
}

/** 한 장소에서 두 사람이 얼마나 비슷했는지: 별점 차 65% + 재방문 의사 차 35% */
export function pairScore(a: PartnerReview, b: PartnerReview): number {
  const ratingSim = 1 - Math.min(4.5, Math.abs(a.rating - b.rating)) / 4.5
  const revisitSim = 1 - Math.abs(REVISIT_RANK[a.revisitIntent] - REVISIT_RANK[b.revisitIntent]) / 2
  return 0.65 * ratingSim + 0.35 * revisitSim
}

export function tasteSyncTier(percent: number): string {
  if (percent >= 85) return '영혼의 단짝 입맛 💞'
  if (percent >= 70) return '꽤 잘 맞는 찰떡 커플 🍓'
  if (percent >= 55) return '서로 다른 매력 발견 중 👀'
  return '반대라서 더 재밌는 조합 🎢'
}

export function computeTasteSync(visits: PlaceVisit[]): TasteSyncStats {
  const scored: (TasteSyncPlace & { avg: number; diff: number })[] = []
  for (const visit of visits) {
    const a = visit.reviews.partner_a
    const b = visit.reviews.partner_b
    if (!a || !b) continue
    scored.push({ visit, score: pairScore(a, b), avg: (a.rating + b.rating) / 2, diff: Math.abs(a.rating - b.rating) })
  }
  const pairedCount = scored.length
  if (pairedCount < TASTE_SYNC_MIN) {
    return { pairedCount, percent: null, tier: null, mostAligned: null, mostDivergent: null }
  }
  const percent = Math.round((scored.reduce((s, x) => s + x.score, 0) / pairedCount) * 100)
  const newer = (x: PlaceVisit, y: PlaceVisit) => y.visitDate.localeCompare(x.visitDate)
  const aligned = [...scored].sort((x, y) => y.score - x.score || y.avg - x.avg || newer(x.visit, y.visit))[0]
  const divergent = [...scored].sort((x, y) => x.score - y.score || y.diff - x.diff || newer(x.visit, y.visit))[0]
  return {
    pairedCount,
    percent,
    tier: tasteSyncTier(percent),
    mostAligned: { visit: aligned.visit, score: aligned.score },
    // 거의 똑같거나(0.95 이상) 점수가 전부 같아 제일 잘 맞은 곳과 같은 장소가 뽑히면 표시하지 않는다
    mostDivergent:
      divergent.score >= 0.95 || divergent.visit.id === aligned.visit.id
        ? null
        : { visit: divergent.visit, score: divergent.score },
  }
}
