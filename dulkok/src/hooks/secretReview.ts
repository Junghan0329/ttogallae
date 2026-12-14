import { useCallback, useSyncExternalStore } from 'react'
import { maskVisit, type MaskedVisit } from '../lib/match'
import type { PlaceVisit } from '../types'
import { useCurrentPartner } from './currentPartner'

/**
 * 시크릿 후기: 내가 후기를 남기기 전에는 짝꿍 후기를 가린다 (서로 영향 안 받고 솔직하게 쓰라고).
 * 사람마다 취향이 달라서 기기(브라우저)별로 켜고 끈다. 기본은 켜짐.
 */
const KEY = 'ttogallae.secretReview'

function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

let current: boolean | null = null
const listeners = new Set<() => void>()

function getSnapshot(): boolean {
  if (current === null) current = read()
  return current
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // 다른 탭에서 바꾼 것도 반영 (key 가 null 이면 다른 탭에서 localStorage.clear())
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== KEY) return
    current = read()
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function setSecretReviewEnabled(on: boolean) {
  current = on
  try {
    window.localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* 저장이 막힌 브라우저면 이번 세션 동안만 유지 */
  }
  for (const l of listeners) l()
}

const getServerSnapshot = () => true

export function useSecretReviewEnabled(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/** 지금 사람·설정에 맞춰 짝꿍 후기를 가리는 함수 (useMemo 의존성으로 써도 되게 안정된 함수) */
export function useVisitMasker(): (visit: PlaceVisit) => MaskedVisit {
  const { me } = useCurrentPartner()
  const on = useSecretReviewEnabled()
  return useCallback((visit: PlaceVisit) => maskVisit(visit, me, on), [me, on])
}
