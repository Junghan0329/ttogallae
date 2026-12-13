import { isDemo, isSupabaseConfigured, supabase } from './supabase'
import type { Membership } from '../types'

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() || ''

export interface DeviceNotificationStatus {
  supported: boolean
  permission: NotificationPermission | 'unsupported'
  swReady: boolean
  vapidConfigured: boolean
  pushSubscribed: boolean
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const output = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i)
  }
  return output
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** PWA 서비스 워커 등록 (안드로이드 share_target + 알림 수신용) */
export function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  const swUrl = `${import.meta.env.BASE_URL}sw.js`
  navigator.serviceWorker.register(swUrl, { scope: import.meta.env.BASE_URL }).catch(() => {
    /* 개발 환경이나 비보안 컨텍스트(LAN HTTP)에서는 조용히 무시 */
  })
}

export async function getDeviceNotificationStatus(): Promise<DeviceNotificationStatus> {
  const supported = typeof window !== 'undefined' && 'Notification' in window
  if (!supported) {
    return {
      supported: false,
      permission: 'unsupported',
      swReady: false,
      vapidConfigured: Boolean(VAPID_PUBLIC_KEY),
      pushSubscribed: false,
    }
  }

  let swReady = false
  let pushSubscribed = false

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
      swReady = Boolean(reg)
      if (reg && 'pushManager' in reg) {
        const sub = await reg.pushManager.getSubscription()
        pushSubscribed = Boolean(sub)
      }
    } catch {
      /* 무시 */
    }
  }

  return {
    supported: true,
    permission: Notification.permission,
    swReady,
    vapidConfigured: Boolean(VAPID_PUBLIC_KEY),
    pushSubscribed,
  }
}

/**
 * 기기 알림 켜기 (3순위 선택 기능):
 * 1) 브라우저/OS 알림 권한 요청 (앱이 열려 있을 때 실시간 기기 알림 즉시 동작)
 * 2) VITE_VAPID_PUBLIC_KEY 가 설정돼 있으면 잠금화면 Web Push 구독까지 자동 등록
 */
export async function enableDeviceNotifications(
  membership: Membership,
  userId: string,
): Promise<{ permission: NotificationPermission; pushSubscribed: boolean; message: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('이 브라우저는 알림을 지원하지 않아. 아이폰은 사파리에서 "홈 화면에 추가" 후 열어줘')
  }

  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('알림 권한이 꺼져 있어. 브라우저 설정에서 알림을 허용해줘')
  }

  let pushSubscribed = false
  if (VAPID_PUBLIC_KEY && 'serviceWorker' in navigator && 'PushManager' in window && isSupabaseConfigured && !isDemo) {
    const reg =
      (await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)) ??
      (await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }))
    await navigator.serviceWorker.ready

    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      })
    }

    const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'))
    const auth = arrayBufferToBase64Url(sub.getKey('auth'))
    if (sub.endpoint && p256dh && auth) {
      const { error } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: userId,
          couple_id: membership.coupleId,
          endpoint: sub.endpoint,
          p256dh,
          auth,
        },
        { onConflict: 'endpoint' },
      )
      if (!error) pushSubscribed = true
    }
  }

  await showLocalNotification('또갈래 알림을 켰어! 🔔', '짝꿍이 가고 싶은 곳을 공유하면 바로 알려줄게 💗', './shared')

  return {
    permission,
    pushSubscribed,
    message: pushSubscribed
      ? '잠금화면 Web Push 알림까지 켰어! 🔔'
      : '기기 알림을 켰어! (잠금화면 백그라운드 Push는 VAPID 키 설정 시 자동 활성화돼)',
  }
}

export async function disableDeviceNotifications(userId: string): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
    const sub = await reg?.pushManager?.getSubscription()
    if (sub) {
      const endpoint = sub.endpoint
      await sub.unsubscribe().catch(() => undefined)
      if (isSupabaseConfigured && !isDemo) {
        await supabase.from('push_subscriptions').delete().eq('user_id', userId).eq('endpoint', endpoint)
      }
    }
  } catch {
    /* 무시 */
  }
}

/** 기기 알림 권한이 켜져 있을 때 즉시 OS 알림 표시 */
export async function showLocalNotification(
  title: string,
  body: string,
  url = './shared',
  tag = 'ttogallae-shared-place',
) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: `${import.meta.env.BASE_URL}icon.svg`,
          badge: `${import.meta.env.BASE_URL}icon.svg`,
          tag,
          data: { url },
        })
        return
      }
    }
    new Notification(title, { body, icon: `${import.meta.env.BASE_URL}icon.svg` })
  } catch {
    /* 일부 모바일 브라우저에서 new Notification 제한 시 무시 */
  }
}

/** 3순위 Web Push Edge Function 이 배포돼 있을 때 짝꿍에게 원격 푸시 발송 (미배포 시 조용히 무시) */
export function triggerRemotePush(sharedPlaceId: string) {
  if (!VAPID_PUBLIC_KEY || !isSupabaseConfigured || isDemo) return
  void supabase.functions.invoke('send-push', { body: { sharedPlaceId } }).catch(() => undefined)
}
