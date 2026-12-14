import { visitChainsOf, type VisitChainInfo } from '../lib/revisits'
import { useVisits } from './data'

/** 이 기록이 같은 곳의 몇 번째 방문인지 (기록이 하나뿐이면 total === 1) */
export function useVisitChain(visitId: string | undefined): VisitChainInfo | undefined {
  const visits = useVisits()
  if (!visits || !visitId) return undefined
  return visitChainsOf(visits).get(visitId)
}
