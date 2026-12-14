import { useSyncExternalStore } from 'react'

/**
 * 이 기기(브라우저)에만 저장하는 작은 설정 하나 (지도 앱 선택, 시크릿 후기 켜기 등).
 * localStorage 에 저장하고, 다른 탭에서 바꾼 것도 바로 반영한다.
 * 저장이 막힌 브라우저(사생활 보호 모드 등)에서는 이번 세션 동안만 기억한다.
 */
export function createLocalSetting<T>(opts: {
  key: string
  fallback: T
  decode: (raw: string | null) => T
  encode: (value: T) => string
}) {
  const { key, fallback, decode, encode } = opts
  let loaded = false // 값 자체가 null 일 수 있어서 '읽었는지'는 따로 기억한다
  let current: T = fallback
  const listeners = new Set<() => void>()

  function read(): T {
    try {
      return decode(window.localStorage.getItem(key))
    } catch {
      return fallback
    }
  }

  function getSnapshot(): T {
    if (!loaded) {
      current = read()
      loaded = true
    }
    return current
  }

  function subscribe(listener: () => void) {
    listeners.add(listener)
    // 다른 탭에서 바꾼 것도 반영 (key 가 null 이면 다른 탭에서 localStorage.clear())
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== key) return
      current = read()
      loaded = true
      listener()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }

  function set(value: T) {
    current = value
    loaded = true
    try {
      window.localStorage.setItem(key, encode(value))
    } catch {
      /* 저장이 막힌 브라우저면 이번 세션 동안만 유지 */
    }
    for (const l of listeners) l()
  }

  const getServerSnapshot = () => fallback

  function useValue(): T {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  }

  return { set, useValue }
}
