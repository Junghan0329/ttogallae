import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { PlaceVisit } from '../types'
import { bothWantRevisit } from './match'
import { visitChainsOf } from './revisits'

// 홈 추억 카드: "N년 전 오늘" 이 있으면 그걸, 없으면 오래 다시 안 간 '둘 다 또갈래' 장소 하나

/** 둘 다 또 가고 싶다고 했는데 이만큼(일) 다시 안 갔으면 꺼내 준다 */
export const FORGOTTEN_DAYS = 90

export type MemoryCard =
  | { kind: 'onThisDay'; visit: PlaceVisit; yearsAgo: number }
  | { kind: 'forgotten'; visit: PlaceVisit; daysSince: number }

/** 날짜 문자열로 만드는 작은 정수 (같은 날엔 같은 장소를 고르려고) */
function daySeed(ymd: string): number {
  let h = 0
  for (const ch of ymd) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

export function pickMemory(visits: PlaceVisit[], today: string): MemoryCard | null {
  const [ty, tm, td] = today.split('-')
  const thisYear = Number(ty)

  // 1) N년 전 오늘 (가장 최근 해 → 같은 해면 먼저 기록한 것)
  const sameDay = visits
    .filter((v) => {
      const [y, m, d] = v.visitDate.split('-')
      return m === tm && d === td && Number(y) < thisYear
    })
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate) || a.createdAt.localeCompare(b.createdAt))
  if (sameDay.length > 0) {
    const v = sameDay[0]
    return { kind: 'onThisDay', visit: v, yearsAgo: thisYear - Number(v.visitDate.slice(0, 4)) }
  }

  // 2) 잊고 있던 또갈래: 그 장소의 '가장 최근 방문' 기준으로 오래된 곳만 (최근에 또 갔으면 빼기)
  const chains = visitChainsOf(visits)
  const seen = new Set<string>()
  const candidates: { visit: PlaceVisit; daysSince: number }[] = []
  for (const v of visits) {
    const info = chains.get(v.id)
    const latest = info ? info.chain.visits[info.chain.visits.length - 1] : v
    if (seen.has(latest.id)) continue
    seen.add(latest.id)
    // 마지막으로 갔을 때도 둘 다 또 가고 싶다고 한 곳만 (다시 가서 마음이 바뀌었으면 안 꺼냄)
    if (!bothWantRevisit(latest)) continue
    const daysSince = differenceInCalendarDays(parseISO(today), parseISO(latest.visitDate))
    if (daysSince >= FORGOTTEN_DAYS) candidates.push({ visit: latest, daysSince })
  }
  if (candidates.length === 0) return null
  candidates.sort((a, b) => a.visit.id.localeCompare(b.visit.id))
  const pick = candidates[daySeed(today) % candidates.length]
  return { kind: 'forgotten', ...pick }
}
