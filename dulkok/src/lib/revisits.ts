import type { PlaceVisit } from '../types'

// "진짜 또 갔다 🔁": 같은 곳을 여러 번 기록하면 한 줄로 묶어 몇 번째 방문인지 알려 준다.
// 묶는 기준
// 1) 카카오 장소 id 가 같으면 같은 곳 (이름을 바꿔 적어도)
// 2) id 가 없으면 '장소 이름 + 동네' 가 둘 다 같을 때만 (동네가 비어 있으면 묶지 않는다)
//    단, 같은 이름·동네에 서로 다른 카카오 id 가 2개 이상이면 체인점 지점이 다른 것이라 이름으로는 묶지 않는다

export interface VisitChain {
  /** 오래된 방문부터 */
  visits: PlaceVisit[]
}

export interface VisitChainInfo {
  chain: VisitChain
  /** 1부터 시작하는 몇 번째 방문 */
  index: number
  total: number
}

/** 비교용 이름: 대소문자·띄어쓰기·기호 차이는 무시 */
export function normalizePlaceText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_.,·()[\]'"!?&/]+/g, '')
    .trim()
}

function nameKey(v: PlaceVisit): string | null {
  const name = normalizePlaceText(v.placeName)
  const region = normalizePlaceText(v.region)
  if (!name || !region) return null
  return `${name}|${region}`
}

function kakaoId(v: PlaceVisit): string | null {
  const id = v.kakaoPlaceId?.trim()
  return id ? id : null
}

const byDate = (a: PlaceVisit, b: PlaceVisit) =>
  a.visitDate.localeCompare(b.visitDate) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

export function buildVisitChains(visits: PlaceVisit[]): Map<string, VisitChainInfo> {
  // union-find
  const parent = new Map<string, string>()
  const find = (x: string): string => {
    let r = x
    while (parent.get(r) !== r) r = parent.get(r)!
    let c = x
    while (parent.get(c) !== r) {
      const n = parent.get(c)!
      parent.set(c, r)
      c = n
    }
    return r
  }
  const union = (a: string, b: string) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent.set(ra, rb)
  }
  for (const v of visits) parent.set(v.id, v.id)

  const byKakao = new Map<string, PlaceVisit[]>()
  const byName = new Map<string, PlaceVisit[]>()
  for (const v of visits) {
    const k = kakaoId(v)
    if (k) pushTo(byKakao, k, v)
    const n = nameKey(v)
    if (n) pushTo(byName, n, v)
  }
  for (const list of byKakao.values()) for (let i = 1; i < list.length; i++) union(list[0].id, list[i].id)
  for (const list of byName.values()) {
    const ids = new Set(list.map(kakaoId).filter(Boolean))
    if (ids.size > 1) continue // 같은 이름의 다른 지점
    for (let i = 1; i < list.length; i++) union(list[0].id, list[i].id)
  }

  const groups = new Map<string, PlaceVisit[]>()
  for (const v of visits) {
    const r = find(v.id)
    pushTo(groups, r, v)
  }
  const result = new Map<string, VisitChainInfo>()
  for (const list of groups.values()) {
    const chain: VisitChain = { visits: [...list].sort(byDate) }
    chain.visits.forEach((v, i) => result.set(v.id, { chain, index: i + 1, total: chain.visits.length }))
  }
  return result
}

/** 장소마다 가장 최근 방문 하나씩 (룰렛·추억처럼 "장소" 단위로 볼 때) */
export function latestVisitsOf(visits: PlaceVisit[]): PlaceVisit[] {
  const chains = visitChainsOf(visits)
  const seen = new Set<VisitChain>()
  const out: PlaceVisit[] = []
  for (const v of visits) {
    const info = chains.get(v.id)
    if (!info) {
      out.push(v)
      continue
    }
    if (seen.has(info.chain)) continue
    seen.add(info.chain)
    out.push(info.chain.visits[info.chain.visits.length - 1])
  }
  return out
}

// 같은 기록 배열이면 다시 계산하지 않는다 (React Query 는 바뀌지 않은 데이터의 배열을 그대로 돌려준다)
const cache = new WeakMap<PlaceVisit[], Map<string, VisitChainInfo>>()

export function visitChainsOf(visits: PlaceVisit[]): Map<string, VisitChainInfo> {
  let m = cache.get(visits)
  if (!m) {
    m = buildVisitChains(visits)
    cache.set(visits, m)
  }
  return m
}
