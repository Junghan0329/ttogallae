import type { PlaceVisit } from '../types'
import { kakaoPointUrl } from './kakao'
import { describeLink, normalizeUrl } from './links'

/** 장소를 열 외부 지도 앱 */
export type MapApp = 'kakao' | 'naver'

export const MAP_APP_IDS: readonly MapApp[] = ['kakao', 'naver']

export const MAP_APPS: Record<
  MapApp,
  { label: string; /** '카카오맵으로', '네이버 지도로' */ withRo: string; emoji: string; className: string }
> = {
  kakao: { label: '카카오맵', withRo: '카카오맵으로', emoji: '📍', className: 'bg-[#FEE500] text-[#191919]' },
  naver: { label: '네이버 지도', withRo: '네이버 지도로', emoji: '🗺️', className: 'bg-[#03C75A] text-white' },
}

/** 지도 검색어: '동네 장소명' (주소보다 가게 이름으로 찾는 게 더 정확하다) */
export function mapQuery(visit: Pick<PlaceVisit, 'placeName' | 'region'>): string {
  return [visit.region, visit.placeName].filter(Boolean).join(' ')
}

export function kakaoMapUrl(query: string): string {
  return `https://map.kakao.com/link/search/${encodeURIComponent(query)}`
}

export function naverMapUrl(query: string): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(query)}`
}

/** 지도 링크를 만들 장소. 좌표·카카오 장소 id·붙여 둔 링크는 없어도 된다 (공유받은 장소는 이름·동네뿐) */
export type PlaceRef = Pick<PlaceVisit, 'placeName' | 'region'> &
  Partial<Pick<PlaceVisit, 'lat' | 'lng' | 'kakaoPlaceId' | 'links'>>

function hostOf(url: string): string | null {
  const normalized = normalizeUrl(url)
  if (!normalized) return null
  try {
    return new URL(normalized).hostname.toLowerCase()
  } catch {
    return null
  }
}

const isHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

/**
 * 기록에 직접 붙여 둔 지도 링크가 있으면 그게 제일 정확하다.
 * - 네이버: map.naver.com / place.naver.com 만 믿는다. naver.me 는 블로그·예약·카페도 쓰는 범용 단축 주소라
 *   '네이버 지도' 버튼이 엉뚱한 곳으로 가지 않게 뺀다 (링크 목록에서는 그대로 열 수 있다).
 * - 카카오: map.kakao.com 계열을 먼저, kko.to / kko.kakao.com 단축 주소는 그다음.
 */
function savedMapLink(app: MapApp, links: PlaceVisit['links']): string | undefined {
  const kind = app === 'kakao' ? 'kakao_map' : 'naver_map'
  const candidates: { url: string; host: string }[] = []
  for (const l of links ?? []) {
    if (describeLink(l.url).kind !== kind) continue
    const host = hostOf(l.url)
    if (!host) continue
    if (app === 'naver' && isHost(host, 'naver.me')) continue
    candidates.push({ url: normalizeUrl(l.url)!, host })
  }
  const full = candidates.find((c) => !isHost(c.host, 'kko.to') && !isHost(c.host, 'kko.kakao.com'))
  return (full ?? candidates[0])?.url
}

/**
 * 장소를 해당 지도 앱에서 여는 링크.
 * - 공통: 기록에 그 앱의 지도 링크를 붙여 뒀으면 그 링크
 * - 카카오: 장소 검색으로 고른 곳이면 장소 페이지(후기·영업시간), 좌표만 있으면 그 지점 핀, 아니면 이름 검색
 * - 네이버: 이름 검색 (네이버는 카카오 장소 id·좌표로 장소 페이지를 바로 열 수 없어서 '동네 + 이름'으로 찾는다)
 */
export function placeUrl(app: MapApp, place: PlaceRef): string {
  const saved = savedMapLink(app, place.links)
  if (saved) return saved
  if (app === 'kakao') {
    if (place.kakaoPlaceId && /^\d+$/.test(place.kakaoPlaceId)) {
      return `https://place.map.kakao.com/${place.kakaoPlaceId}`
    }
    if (Number.isFinite(place.lat) && Number.isFinite(place.lng)) {
      return kakaoPointUrl(place.placeName, place.lat!, place.lng!)
    }
    return kakaoMapUrl(mapQuery(place))
  }
  return naverMapUrl(mapQuery(place))
}

/** 공유받은 장소: 공유할 때 딸려 온 지도 링크가 있으면 그걸, 없으면 선호 지도 앱에서 '동네 + 이름'으로 검색 */
export function sharedPlaceMapUrl(app: MapApp, place: { mapUrl?: string; placeName: string; region: string }): string {
  return place.mapUrl || placeUrl(app, { placeName: place.placeName, region: place.region.trim() })
}

/** 위 링크 버튼에 붙일 이름 */
export function sharedPlaceMapLabel(app: MapApp, place: { mapUrl?: string }): string {
  return place.mapUrl ? '🗺️ 지도 열기' : `${MAP_APPS[app].emoji} ${MAP_APPS[app].label}`
}

/** 선호 앱을 앞에 둔 순서 */
export function orderedMapApps(preferred: MapApp): MapApp[] {
  return [preferred, ...MAP_APP_IDS.filter((a) => a !== preferred)]
}
