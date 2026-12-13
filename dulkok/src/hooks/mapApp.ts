import { useSyncExternalStore } from 'react'
import type { MapApp } from '../lib/mapApps'

/** 장소를 열 때 먼저 쓸 지도 앱. 사람마다 쓰는 앱이 달라서 기기(브라우저)별로 저장한다. */
const KEY = 'ttogallae.mapApp'
const DEFAULT: MapApp = 'kakao'

function read(): MapApp {
  try {
    return window.localStorage.getItem(KEY) === 'naver' ? 'naver' : DEFAULT
  } catch {
    return DEFAULT
  }
}

let current: MapApp | null = null
const listeners = new Set<() => void>()

function getSnapshot(): MapApp {
  if (current === null) current = read()
  return current
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // 다른 탭에서 바꾼 것도 반영
  const onStorage = (e: StorageEvent) => {
    // key 가 null 이면 다른 탭에서 localStorage.clear() 한 것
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

export function setPreferredMapApp(app: MapApp) {
  current = app
  try {
    window.localStorage.setItem(KEY, app)
  } catch {
    /* 저장이 막힌 브라우저면 이번 세션 동안만 유지 */
  }
  for (const l of listeners) l()
}

const getServerSnapshot = (): MapApp => DEFAULT

export function usePreferredMapApp(): MapApp {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
