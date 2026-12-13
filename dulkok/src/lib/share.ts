import type { CoupleProfile, PlaceVisit } from '../types'
import { REVISIT_MAP } from './constants'
import { describeLink, normalizeUrl } from './links'
import { MAP_APPS, orderedMapApps, placeUrl, type MapApp } from './mapApps'
import { averageRating, bothWantRevisit } from './match'

export { kakaoMapUrl, mapQuery, naverMapUrl } from './mapApps'

/** 퍼센트 인코딩된 한글만 다시 한글로 풀어서 메신저에서 읽기 좋게 (공백 등은 인코딩 유지) */
export function readableUrl(url: string): string {
  // 3바이트 UTF-8 글자(한글 포함) 묶음만 골라서 푼다
  return url.replace(/(?:%E[0-9A-F](?:%[89AB][0-9A-F]){2})+/gi, (m) => {
    try {
      const d = decodeURIComponent(m)
      return /^[가-힣ㄱ-ㅎㅏ-ㅣ]+$/.test(d) ? d : m
    } catch {
      return m
    }
  })
}

/** '02-123-4567' → 'tel:021234567' (숫자와 + 만 남김) */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export interface ShareOptions {
  /** 우리 평점·한 줄 평도 같이 보낼지 */
  withReviews: boolean
  /** 보내는 사람이 고른 지도 앱 (그 링크를 먼저 적는다) */
  mapApp?: MapApp
}

/** 카톡 등에 붙여넣기 좋은 장소 정보 텍스트 */
export function buildShareText(visit: PlaceVisit, couple: CoupleProfile, opts: ShareOptions): string {
  const lines: string[] = []
  lines.push(`📍 ${visit.placeName}${visit.region ? ` · ${visit.region}` : ''}`)
  if (visit.address) lines.push(`🏠 ${visit.address}`)
  if (visit.phone) lines.push(`☎️ ${visit.phone}`)
  // 받는 사람마다 쓰는 지도 앱이 달라서 두 지도 링크를 다 넣는다. 저장된 지도 링크가 그대로 쓰이면 위 목록에서는 뺀다.
  const mapEntries = orderedMapApps(opts.mapApp ?? 'kakao').map((app) => ({ app, url: placeUrl(app, visit) }))
  const mapUrls = new Set(mapEntries.map((e) => e.url))
  for (const l of visit.links ?? []) {
    if (mapUrls.has(normalizeUrl(l.url) ?? l.url)) continue
    const info = describeLink(l.url)
    lines.push(`${info.emoji} ${l.label || info.label}: ${l.url}`)
  }
  if (visit.infoNote) lines.push(`💡 ${visit.infoNote}`)
  for (const { app, url } of mapEntries) {
    lines.push(`${MAP_APPS[app].emoji} ${MAP_APPS[app].label}: ${readableUrl(url)}`)
  }

  if (opts.withReviews) {
    const avg = averageRating(visit)
    const reviewLines: string[] = []
    for (const pid of ['partner_a', 'partner_b'] as const) {
      const r = visit.reviews[pid]
      if (!r) continue
      const p = couple.partners[pid]
      const revisit = REVISIT_MAP[r.revisitIntent]
      reviewLines.push(
        `${p.avatarEmoji} ${p.name} ★${r.rating.toFixed(1)} ${revisit.emoji}${r.comment ? ` "${r.comment}"` : ''}`,
      )
    }
    if (reviewLines.length) {
      lines.push('')
      lines.push(
        `우리 평점 ★${avg!.toFixed(1)}${bothWantRevisit(visit) ? ' · 💛 둘 다 또 가고 싶은 곳' : ''}`,
      )
      lines.push(...reviewLines)
    }
  }
  lines.push('')
  lines.push('— 또갈래에서 보냄 💌')
  return lines.join('\n')
}

/** 클립보드 복사. 보안 연결이 아니라 Clipboard API가 없을 때는 예전 방식으로 복사한다. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 아래 대체 방식으로 */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function canNativeShare(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
}

/** 휴대폰 공유 시트(카톡 등). 사용자가 닫으면 'cancelled' */
export async function nativeShare(title: string, text: string): Promise<'shared' | 'cancelled' | 'failed'> {
  if (!canNativeShare()) return 'failed'
  try {
    await navigator.share({ title, text })
    return 'shared'
  } catch (e) {
    return (e as DOMException)?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}
