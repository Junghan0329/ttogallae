import { useSyncExternalStore } from 'react'
import { arrivedViaRecoveryLink } from '../lib/authLinkError'

// 비밀번호 재설정 링크로 들어와 "새 비밀번호 정하기"를 띄워야 하는 계정.
// - 이 탭이 재설정 링크 주소(#…type=recovery)로 열렸을 때만 시작한다.
//   다른 탭에서 온 로그인 소식(BroadcastChannel)으로는 시작하지 않는다.
// - 새로고침해도 다시 뜨게 계정 id 를 이 탭(sessionStorage)에만 기억한다.
//   세션 계정이 다르면 띄우지 않고 지운다.

const KEY = 'ttogallae.passwordRecovery'

function read(): string | null {
  try {
    return window.sessionStorage.getItem(KEY)
  } catch {
    return null
  }
}
function write(userId: string | null) {
  try {
    if (userId) window.sessionStorage.setItem(KEY, userId)
    else window.sessionStorage.removeItem(KEY)
  } catch {
    /* 저장소가 막혀 있으면 이번 화면에서만 기억한다 */
  }
}

let recoveryUserId: string | null = typeof window === 'undefined' ? null : read()
let arrivalUsed = false
const listeners = new Set<() => void>()
function set(next: string | null) {
  if (next === recoveryUserId) return
  recoveryUserId = next
  listeners.forEach((l) => l())
}

/**
 * 로그인 상태가 바뀔 때마다 AuthProvider 가 부른다.
 * 재설정 링크로 열린 탭의 첫 세션이면 복구를 시작하고, 다른 계정이거나 로그아웃이면 지운다.
 */
export function syncRecovery(userId: string | undefined) {
  // 링크로 열린 탭의 "첫" 로그인 상태만 본다. 링크 처리가 실패해 세션이 없었다면,
  // 나중에 같은 탭에서 평소처럼 로그인해도 새 비밀번호 화면이 뜨지 않게 한 번 보고 끝낸다
  if (!arrivalUsed && arrivedViaRecoveryLink()) {
    arrivalUsed = true
    if (userId) {
      write(userId)
      set(userId)
      return
    }
  }
  if (recoveryUserId && recoveryUserId !== userId) {
    write(null)
    set(null)
  }
}

/** 새 비밀번호를 저장했으면 새로고침해도 다시 안 뜨게 저장소만 지운다 (완료 화면은 그대로) */
export function completeRecovery() {
  write(null)
}

/** 완료 화면을 닫거나 "나중에 할래" */
export function finishRecovery() {
  write(null)
  set(null)
}

/** 새 비밀번호를 정해야 하는 계정 id (없으면 null) */
export function useRecoveryUserId(): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => recoveryUserId,
    () => null,
  )
}
