// 또갈래 PWA 서비스 워커 (안드로이드 share_target 활성화 + 기기/Web Push 알림 수신)
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// 캐시 충돌을 피하기 위해 네트워크 그대로 통과 (PWA 설치·share_target 요건 충족)
self.addEventListener('fetch', () => {})

self.addEventListener('push', (event) => {
  let payload = {
    title: '또갈래 💌',
    body: '짝꿍이 가고 싶은 곳을 보냈어!',
    url: './shared',
  }
  if (event.data) {
    try {
      const parsed = event.data.json()
      payload = { ...payload, ...parsed }
    } catch {
      const text = event.data.text()
      if (text) payload.body = text
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icon.svg',
      badge: './icon.svg',
      tag: payload.tag || 'ttogallae-shared-place',
      data: { url: payload.url || './shared' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const rawUrl = (event.notification.data && event.notification.data.url) || './shared'
  const targetUrl = new URL(rawUrl, self.registration.scope).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // 외부 예약 링크면 새 탭/창으로 바로 열기
      const isExternal = !targetUrl.startsWith(self.registration.scope)
      if (!isExternal) {
        for (const client of clients) {
          if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
            client.navigate(targetUrl).catch(() => undefined)
            return client.focus()
          }
        }
      }
      return self.clients.openWindow(targetUrl)
    }),
  )
})
