import type { PlaceCategory, PlaceVisit, SharedPlace } from '../types'
import { CATEGORIES } from './constants'
import { bothWantRevisit } from './match'
import { latestVisitsOf } from './revisits'

/** 룰렛 후보: 공유함의 가고 싶은 곳(아직 안 간 곳) + 둘 다 또 가고 싶다고 한 기록 */
export type RouletteCandidate =
  | { kind: 'shared'; id: string; placeName: string; region: string; item: SharedPlace }
  | { kind: 'revisit'; id: string; placeName: string; region: string; category: PlaceCategory; visit: PlaceVisit }

export type RouletteSource = 'all' | 'shared' | 'revisit'

export interface RouletteFilter {
  source: RouletteSource
  region: string | null
  /** 카테고리는 기록(둘 다 또갈래)에만 있어서 source === 'revisit' 일 때만 쓴다 */
  category: PlaceCategory | null
}

export const EMPTY_FILTER: RouletteFilter = { source: 'all', region: null, category: null }

export function buildCandidates(shared: SharedPlace[], visits: PlaceVisit[]): RouletteCandidate[] {
  const a: RouletteCandidate[] = shared
    .filter((s) => s.status === 'saved')
    .map((s) => ({ kind: 'shared', id: `s:${s.id}`, placeName: s.placeName, region: s.region.trim(), item: s }))
  // 여러 번 간 곳은 한 번만, 마지막으로 갔을 때도 둘 다 또 가고 싶다고 한 곳만
  const b: RouletteCandidate[] = latestVisitsOf(visits)
    .filter(bothWantRevisit)
    .map((v) => ({
      kind: 'revisit',
      id: `v:${v.id}`,
      placeName: v.placeName,
      region: v.region.trim(),
      category: v.category,
      visit: v,
    }))
  return [...a, ...b]
}

/** 출처로만 거른 후보 (동네·카테고리 칩을 만들 때 쓴다) */
export function bySource(all: RouletteCandidate[], source: RouletteSource): RouletteCandidate[] {
  return source === 'all' ? all : all.filter((c) => c.kind === source)
}

export function applyFilter(all: RouletteCandidate[], f: RouletteFilter): RouletteCandidate[] {
  return bySource(all, f.source).filter(
    (c) =>
      (!f.region || c.region === f.region) &&
      (f.source !== 'revisit' || !f.category || (c.kind === 'revisit' && c.category === f.category)),
  )
}

/** 동네 칩 목록 (빈 동네 제외, 많이 나온 순 → 가나다순) */
export function regionsOf(list: RouletteCandidate[]): string[] {
  const count = new Map<string, number>()
  for (const c of list) if (c.region) count.set(c.region, (count.get(c.region) ?? 0) + 1)
  return [...count.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'ko')).map(([r]) => r)
}

/** 카테고리 칩 목록 (둘 다 또갈래 후보에 실제로 있는 것만) */
export function categoriesOf(list: RouletteCandidate[]): PlaceCategory[] {
  const set = new Set<PlaceCategory>()
  for (const c of list) if (c.kind === 'revisit') set.add(c.category)
  return CATEGORIES.map((c) => c.id).filter((id) => set.has(id)) // 앱 다른 화면과 같은 순서
}

/** 하나 뽑기. 후보가 2곳 이상이면 직전 당첨은 빼고 뽑는다 (같은 곳 연속 당첨 방지) */
export function pickOne(
  list: RouletteCandidate[],
  lastId: string | null,
  random: () => number = Math.random,
): RouletteCandidate | null {
  if (list.length === 0) return null
  const pool = list.length > 1 && lastId ? list.filter((c) => c.id !== lastId) : list
  const from = pool.length > 0 ? pool : list
  return from[Math.min(from.length - 1, Math.floor(random() * from.length))]
}

/** 감속 셔플 간격 (ms): 빠르게 넘어가다 점점 느려지며 멈춘다. 합계 약 1.6초 */
export const SPIN_DELAYS = [45, 50, 55, 60, 70, 80, 95, 110, 130, 155, 185, 220, 280]
