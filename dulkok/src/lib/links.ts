export type LinkKind =
  | 'naver_booking'
  | 'catchtable'
  | 'tabling'
  | 'travel_booking'
  | 'naver_map'
  | 'kakao_map'
  | 'instagram'
  | 'youtube'
  | 'blog'
  | 'website'

export interface LinkInfo {
  kind: LinkKind
  label: string
  emoji: string
  isReservation: boolean
}

const MAX_DISPLAY_LENGTH = 32

const WEBSITE_INFO: LinkInfo = {
  kind: 'website',
  label: '웹사이트',
  emoji: '🔗',
  isReservation: false,
}

const HAS_SCHEME_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:/
const BARE_HOST_PORT_RE = /^[^/:?#\s]+\.[^/:?#\s]+:\d+(?:[/?#]|$)/

function matchesDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`)
}

function matchesAny(hostname: string, domains: readonly string[]): boolean {
  return domains.some((d) => matchesDomain(hostname, d))
}

const CATCHTABLE_DOMAINS = ['catchtable.co.kr', 'catchtable.net'] as const
const TRAVEL_BOOKING_DOMAINS = [
  'yanolja.com',
  'yeogi.com',
  'goodchoice.kr',
  'airbnb.co.kr',
  'airbnb.com',
  'booking.com',
  'agoda.com',
  'stayfolio.com',
] as const
const NAVER_MAP_DOMAINS = ['map.naver.com', 'place.naver.com'] as const
const KAKAO_MAP_DOMAINS = ['map.kakao.com', 'kko.to', 'kko.kakao.com'] as const
const INSTAGRAM_DOMAINS = ['instagram.com', 'instagr.am'] as const
const YOUTUBE_DOMAINS = ['youtube.com', 'youtu.be'] as const
const BLOG_DOMAINS = ['blog.naver.com', 'tistory.com', 'brunch.co.kr'] as const

/** trim; add https:// when the scheme is missing; accept only http/https with a hostname containing a dot; return the normalized href or null if invalid */
export function normalizeUrl(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  let candidate: string
  if (trimmed.startsWith('//')) {
    candidate = `https:${trimmed}`
  } else if (HAS_SCHEME_RE.test(trimmed) && !BARE_HOST_PORT_RE.test(trimmed)) {
    candidate = trimmed
  } else {
    candidate = `https://${trimmed}`
  }

  let parsed: URL
  try {
    parsed = new URL(candidate)
  } catch {
    return null
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null

  const host = parsed.hostname
  if (!host || !host.includes('.') || host.split('.').some((label) => label.length === 0)) {
    return null
  }

  return parsed.href
}

/** classify by hostname (and path where needed); never throws — invalid input falls back to 'website' */
export function describeLink(url: string): LinkInfo {
  const normalized = normalizeUrl(url)
  if (!normalized) return WEBSITE_INFO

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    return WEBSITE_INFO
  }

  const host = parsed.hostname.toLowerCase()
  const path = parsed.pathname.toLowerCase()

  if (
    matchesDomain(host, 'booking.naver.com') ||
    (matchesDomain(host, 'place.naver.com') && /\/booking(?:\/|$)/.test(path))
  ) {
    return { kind: 'naver_booking', label: '네이버 예약', emoji: '📅', isReservation: true }
  }

  if (matchesAny(host, CATCHTABLE_DOMAINS)) {
    return { kind: 'catchtable', label: '캐치테이블', emoji: '🍽️', isReservation: true }
  }

  if (matchesDomain(host, 'tabling.co.kr')) {
    return { kind: 'tabling', label: '테이블링', emoji: '⏳', isReservation: true }
  }

  if (matchesAny(host, TRAVEL_BOOKING_DOMAINS)) {
    return { kind: 'travel_booking', label: '숙소 예약', emoji: '🏨', isReservation: true }
  }

  if (matchesDomain(host, 'naver.me')) {
    return { kind: 'naver_map', label: '네이버 링크', emoji: '🗺️', isReservation: false }
  }

  if (matchesAny(host, NAVER_MAP_DOMAINS)) {
    return { kind: 'naver_map', label: '네이버 지도', emoji: '🗺️', isReservation: false }
  }

  if (matchesAny(host, KAKAO_MAP_DOMAINS)) {
    return { kind: 'kakao_map', label: '카카오맵', emoji: '📍', isReservation: false }
  }

  if (matchesAny(host, INSTAGRAM_DOMAINS)) {
    return { kind: 'instagram', label: '인스타그램', emoji: '📸', isReservation: false }
  }

  if (matchesAny(host, YOUTUBE_DOMAINS)) {
    return { kind: 'youtube', label: '유튜브', emoji: '▶️', isReservation: false }
  }

  if (matchesAny(host, BLOG_DOMAINS)) {
    return { kind: 'blog', label: '블로그', emoji: '📝', isReservation: false }
  }

  return WEBSITE_INFO
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text
}

/** short display text: hostname without www. + path, max ~32 chars with '…' */
export function displayUrl(url: string): string {
  const normalized = normalizeUrl(url)
  if (!normalized) return truncateText(url.trim(), MAX_DISPLAY_LENGTH)

  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    return truncateText(url.trim(), MAX_DISPLAY_LENGTH)
  }

  const host = parsed.hostname.replace(/^www\./i, '')
  let decodedPath = parsed.pathname
  try {
    decodedPath = decodeURIComponent(parsed.pathname)
  } catch {
    /* 잘못된 퍼센트 인코딩은 원문 유지 */
  }
  const cleanPath = decodedPath.replace(/\/+$/, '')
  return truncateText(`${host}${cleanPath}`, MAX_DISPLAY_LENGTH)
}

/** first link whose describeLink(...).isReservation is true, else undefined */
export function findReservationLink<T extends { url: string }>(links: T[] | undefined): T | undefined {
  if (!links || links.length === 0) return undefined
  return links.find((link) => describeLink(link.url).isReservation)
}
