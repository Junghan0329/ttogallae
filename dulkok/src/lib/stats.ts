import { PARTNER_IDS } from './constants'
import { bothWantRevisit } from './match'
import type { PartnerId, PlaceCategory, PlaceVisit } from '../types'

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
