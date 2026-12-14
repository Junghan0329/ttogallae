import type { PlaceCategory } from '../types'

const KAKAO_SDK_ATTR = 'data-ttogallae-kakao-sdk'
const LOAD_TIMEOUT_MS = 12_000

/** 기본 지도 중심 (서울시청) */
export const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 } as const

let loadPromise: Promise<typeof kakao> | null = null

export function hasKakaoKey(): boolean {
  return Boolean(import.meta.env.VITE_KAKAO_JS_KEY?.trim())
}

/** 카카오맵 특정 좌표로 바로 열리는 외부 링크 */
export function kakaoPointUrl(label: string, lat: number, lng: number): string {
  return `https://map.kakao.com/link/map/${encodeURIComponent(label.trim() || '장소')},${lat},${lng}`
}

function getKakaoGlobal(): typeof kakao | undefined {
  return (window as unknown as { kakao?: typeof kakao }).kakao
}

/**
 * 카카오맵 JS SDK를 한 번만 주입하고 로드한다.
 * 실패하면 메모이즈된 프로미스를 초기화해서 다음 호출에서 다시 시도할 수 있게 한다.
 */
export function loadKakaoMaps(): Promise<typeof kakao> {
  const key = import.meta.env.VITE_KAKAO_JS_KEY?.trim()
  if (!key) {
    return Promise.reject(new Error('카카오맵 JavaScript 키가 설정되지 않았어.'))
  }

  const existing = getKakaoGlobal()
  if (existing?.maps?.Map && existing?.maps?.services) {
    return Promise.resolve(existing)
  }

  if (loadPromise) return loadPromise

  loadPromise = new Promise<typeof kakao>((resolve, reject) => {
    const fail = (message: string, removeScript = true) => {
      loadPromise = null
      if (removeScript) {
        document.querySelector(`script[${KAKAO_SDK_ATTR}]`)?.remove()
      }
      reject(new Error(message))
    }

    const onLoaded = () => {
      const k = getKakaoGlobal()
      if (!k?.maps?.load) {
        fail('카카오맵을 불러오지 못했어. JavaScript 키와 사이트 도메인 등록을 확인해줘.')
        return
      }
      k.maps.load(() => {
        const ready = getKakaoGlobal()
        if (!ready?.maps?.Map) {
          fail('카카오맵 초기화에 실패했어. 카카오맵 사용 설정(ON)을 확인해줘.')
          return
        }
        resolve(ready)
      })
    }

    // 이전 시도가 남아 있으면 제거하고 새로 주입
    document.querySelector(`script[${KAKAO_SDK_ATTR}]`)?.remove()

    const script = document.createElement('script')
    script.setAttribute(KAKAO_SDK_ATTR, 'true')
    script.async = true
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services,clusterer`

    const timer = window.setTimeout(() => {
      fail('카카오맵 응답이 너무 오래 걸려. 네트워크나 도메인 설정을 확인해줘.')
    }, LOAD_TIMEOUT_MS)

    script.onload = () => {
      window.clearTimeout(timer)
      onLoaded()
    }
    script.onerror = () => {
      window.clearTimeout(timer)
      fail('카카오맵을 불러오지 못했어. JavaScript 키, 사이트 도메인 등록, 카카오맵 사용 설정(ON)을 확인해줘.')
    }

    document.head.appendChild(script)
  })

  return loadPromise
}

const METRO_PREFIXES = ['부산', '대구', '인천', '광주', '대전', '울산'] as const

/**
 * 카카오 주소에서 짧은 동네/지역명을 뽑는다.
 * - 서울: 3번째 토큰('성수동1가' → '성수동', '연남동' → '연남동') 우선, 도로명 주소만 있으면 구 사용
 * - 세종: '세종'
 * - 그 외 광역시/도: 시·군·구 단위 ('경주시' → '경주', '가평군' → '가평', '해운대구' 유지)
 */
export function deriveRegion(addressName?: string, roadAddressName?: string): string {
  const source = (addressName?.trim() || roadAddressName?.trim() || '').trim()
  if (!source) return ''
  const tokens = source.split(/\s+/)
  if (tokens.length === 0) return ''

  const first = tokens[0]

  if (first.startsWith('서울')) {
    const third = tokens[2]
    if (third && !/(?:로|길|\d+)$/.test(third)) {
      return third.replace(/(동)\d+가$/, '$1')
    }
    return tokens[1] ?? '서울'
  }

  if (first.startsWith('세종')) {
    return '세종'
  }

  const second = tokens[1]
  if (!second) return first

  if (METRO_PREFIXES.some((prefix) => first.startsWith(prefix))) {
    return second
  }

  // 도 단위 (경기 수원시, 경북 경주시, 제주특별자치도 서귀포시, 강원 강릉시, 충남 태안군 등)
  if (second.length >= 3 && (second.endsWith('시') || second.endsWith('군'))) {
    return second.slice(0, -1)
  }
  return second
}

/** 카카오 category_group_code / category_name → 또갈래 카테고리 힌트 */
export function mapKakaoCategory(
  groupCode?: string | string[],
  categoryName?: string,
): PlaceCategory | undefined {
  const code = Array.isArray(groupCode) ? groupCode[0] : groupCode
  const name = categoryName ?? ''

  // 술집은 카카오에서 FD6(음식점) 아래로 잡히므로 먼저 확인
  if (name.includes('술집')) return 'bar'

  switch (code) {
    case 'CE7':
      return 'cafe'
    case 'FD6':
      return 'restaurant'
    case 'CT1':
      return 'exhibition'
    case 'AT4':
      if (name.includes('미술관') || name.includes('박물관') || name.includes('전시')) {
        return 'exhibition'
      }
      return 'outdoor'
    case 'AD5':
      return 'travel'
    default:
      return undefined
  }
}

/** 주소 문자열을 위도·경도로 변환 (네이버 지도 공유 주소로도 지도 핀 좌표를 채우기 위해 사용, 실패 시 null) */
export async function geocodeAddress(address: string): Promise<{ lat: number; lng: number } | null> {
  const query = address.trim()
  if (!query || !hasKakaoKey()) return null
  try {
    const k = await loadKakaoMaps()
    const geocoder = new k.maps.services.Geocoder()
    return await new Promise<{ lat: number; lng: number } | null>((resolve) => {
      geocoder.addressSearch(query, (result, status) => {
        if (status === k.maps.services.Status.OK && result.length > 0) {
          const lat = Number(result[0].y)
          const lng = Number(result[0].x)
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            resolve({ lat, lng })
            return
          }
        }
        resolve(null)
      })
    })
  } catch {
    return null
  }
}

/** 카카오 장소 검색에서 고른 장소 (기록 폼에 이름·주소·동네·전화·좌표를 채운다) */
export interface PickedPlace {
  placeName: string
  address: string
  region: string
  phone?: string
  lat: number
  lng: number
  kakaoPlaceId: string
  placeUrl: string
  categoryHint?: PlaceCategory
}

/** 카카오 장소 검색 결과 → PickedPlace. 좌표가 이상하면 null */
export function toPickedPlace(item: kakao.maps.services.PlacesSearchResultItem): PickedPlace | null {
  const lat = Number(item.y)
  const lng = Number(item.x)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  return {
    placeName: item.place_name,
    address: item.road_address_name || item.address_name || '',
    region: deriveRegion(item.address_name, item.road_address_name),
    phone: item.phone?.trim() || undefined,
    lat,
    lng,
    kakaoPlaceId: item.id,
    placeUrl: item.place_url,
    categoryHint: mapKakaoCategory(item.category_group_code, item.category_name),
  }
}

/** 검색 결과에 붙은 짧은 카테고리 이름 ('카페', '일식' 등) */
export function leafCategory(item: kakao.maps.services.PlacesSearchResultItem): string {
  if (item.category_group_name) return item.category_group_name
  if (!item.category_name) return ''
  const parts = item.category_name
    .split('>')
    .map((s) => s.trim())
    .filter(Boolean)
  return parts[parts.length - 1] ?? ''
}
