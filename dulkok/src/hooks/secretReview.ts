import { useCallback } from 'react'
import { maskVisit, type MaskedVisit } from '../lib/match'
import type { PlaceVisit } from '../types'
import { useCurrentPartner } from './currentPartner'
import { createLocalSetting } from './localStore'

/**
 * 시크릿 후기: 내가 후기를 남기기 전에는 짝꿍 후기를 가린다 (서로 영향 안 받고 솔직하게 쓰라고).
 * 사람마다 취향이 달라서 기기(브라우저)별로 켜고 끈다. 기본은 켜짐.
 */
const store = createLocalSetting<boolean>({
  key: 'ttogallae.secretReview',
  fallback: true,
  decode: (raw) => raw !== '0',
  encode: (on) => (on ? '1' : '0'),
})

export const setSecretReviewEnabled = store.set

export function useSecretReviewEnabled(): boolean {
  return store.useValue()
}

/** 지금 사람·설정에 맞춰 짝꿍 후기를 가리는 함수 (useMemo 의존성으로 써도 되게 안정된 함수) */
export function useVisitMasker(): (visit: PlaceVisit) => MaskedVisit {
  const { me } = useCurrentPartner()
  const on = useSecretReviewEnabled()
  return useCallback((visit: PlaceVisit) => maskVisit(visit, me, on), [me, on])
}
