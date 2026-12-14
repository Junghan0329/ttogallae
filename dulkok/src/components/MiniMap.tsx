import { ExternalLink, List, Loader2, LocateFixed, MapPin, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { EmptyState, PrimaryButton } from './ui'
import { usePreferredMapApp } from '../hooks/mapApp'
import { DEFAULT_CENTER, hasKakaoKey, leafCategory, loadKakaoMaps, toPickedPlace, type PickedPlace } from '../lib/kakao'
import { MAP_APPS, placeUrl, type PlaceRef } from '../lib/mapApps'

type SdkState = 'missing-key' | 'loading' | 'ready' | 'error'

const PICKER_HEART_PATH =
  'M24 42C24 42 4 29.4 4 15.2C4 8.6 9.1 3.5 15.4 3.5C19.3 3.5 22.5 5.6 24 8.6C25.5 5.6 28.7 3.5 32.6 3.5C38.9 3.5 44 8.6 44 15.2C44 29.4 24 42 24 42Z'

/** 상세 화면용 작은 정적 지도. 탭하면 우리 탭에서 고른 지도 앱(카카오맵/네이버 지도)으로 열린다. 키가 없거나 로드 실패면 아무것도 그리지 않는다. */
export function MiniMap({
  lat,
  lng,
  label,
  region,
  kakaoPlaceId,
  links,
  className = '',
}: {
  lat: number
  lng: number
  label: string
  region?: string
  kakaoPlaceId?: string
  links?: PlaceRef['links']
  className?: string
}) {
  const mapApp = usePreferredMapApp()
  const openHref = placeUrl(mapApp, { placeName: label, region: region ?? '', lat, lng, kakaoPlaceId, links })
  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<kakao.maps.Map | null>(null)
  const markerRef = useRef<kakao.maps.Marker | null>(null)

  useEffect(() => {
    if (!hasKakaoKey()) return
    let cancelled = false
    loadKakaoMaps()
      .then(() => {
        if (!cancelled) setSdkState('ready')
      })
      .catch(() => {
        if (!cancelled) setSdkState('error')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (sdkState !== 'ready' || !containerRef.current) return
    const pos = new kakao.maps.LatLng(lat, lng)

    if (!mapRef.current) {
      const map = new kakao.maps.Map(containerRef.current, {
        center: pos,
        level: 3,
        draggable: false,
        scrollwheel: false,
        disableDoubleClick: true,
        disableDoubleClickZoom: true,
      })
      map.setDraggable(false)
      map.setZoomable(false)
      const marker = new kakao.maps.Marker({ map, position: pos, clickable: false })
      mapRef.current = map
      markerRef.current = marker
    } else {
      mapRef.current.setCenter(pos)
      markerRef.current?.setPosition(pos)
      mapRef.current.relayout()
    }
  }, [sdkState, lat, lng])

  useEffect(() => {
    return () => {
      markerRef.current?.setMap(null)
      markerRef.current = null
      mapRef.current = null
    }
  }, [])

  if (sdkState === 'missing-key' || sdkState === 'error') {
    return null
  }

  return (
    <a
      href={openHref}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${label} ${MAP_APPS[mapApp].withRo} 열기`}
      className={`squish group relative block h-40 w-full overflow-hidden rounded-3xl border border-line bg-primary-tint/40 shadow-card ${className}`}
    >
      <div ref={containerRef} className="pointer-events-none size-full" />

      {sdkState === 'loading' && (
        <div className="absolute inset-0 grid place-items-center bg-paper/80">
          <Loader2 size={20} className="animate-spin text-primary" />
        </div>
      )}

      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full border border-line bg-surface/92 px-3 py-1 text-[11px] font-bold text-primary-dark shadow-card backdrop-blur">
        <span aria-hidden>💗</span> {MAP_APPS[mapApp].withRo} 열기
        <ExternalLink size={11} />
      </span>
    </a>
  )
}

/**
 * 지도에서 장소 찾기·위치 고르기 전체화면 오버레이.
 * - 위 검색창: 카카오 장소 검색 → 지도 위 번호 핀 + 아래 목록. 고르면 그 장소로 이동하고 이름·주소·동네까지 채운다.
 * - 검색 없이 지도를 움직이면 가운데 하트 핀 위치(좌표)만 고른다.
 */
export function LocationPicker({
  initial,
  initialQuery = '',
  onPick,
  onPickPlace,
  onClose,
}: {
  initial?: { lat: number; lng: number }
  /** 처음 열 때 검색할 말 (위치가 아직 없을 때만 자동 검색) */
  initialQuery?: string
  onPick: (pos: { lat: number; lng: number }) => void
  /** 검색 결과에서 장소를 골랐을 때. 없으면 검색창을 숨긴다 */
  onPickPlace?: (place: PickedPlace) => void
  onClose: () => void
}) {
  const hasInitial = Boolean(initial)
  const initialLat = initial?.lat ?? DEFAULT_CENTER.lat
  const initialLng = initial?.lng ?? DEFAULT_CENTER.lng
  const searchable = Boolean(onPickPlace)

  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const [sdkError, setSdkError] = useState('')
  const [retryTick, setRetryTick] = useState(0)

  const [center, setCenter] = useState<{ lat: number; lng: number }>({ lat: initialLat, lng: initialLng })
  const [dragging, setDragging] = useState(false)
  const [locating, setLocating] = useState(false)
  const [geoNotice, setGeoNotice] = useState('')

  // 장소 검색
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<kakao.maps.services.PlacesSearchResultItem[]>([])
  const [searching, setSearching] = useState(false)
  const [searchNotice, setSearchNotice] = useState('')
  const [listOpen, setListOpen] = useState(false)
  const [selected, setSelectedState] = useState<kakao.maps.services.PlacesSearchResultItem | null>(null)
  // 지도 칸 크기 변화 콜백(ResizeObserver)이 화면 갱신 효과보다 먼저 돌 수 있어서, 고른 장소는 ref 에 바로 적어 둔다
  const selectedRef = useRef(selected)
  const setSelected = useCallback((item: kakao.maps.services.PlacesSearchResultItem | null) => {
    selectedRef.current = item
    setSelectedState(item)
  }, [])

  const mapBoxRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<kakao.maps.Map | null>(null)
  const placesRef = useRef<kakao.maps.services.Places | null>(null)
  const overlaysRef = useRef<kakao.maps.CustomOverlay[]>([])
  const reqIdRef = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => {
    if (!hasKakaoKey()) return
    let cancelled = false
    loadKakaoMaps()
      .then((k) => {
        if (!cancelled) {
          placesRef.current = new k.maps.services.Places()
          setSdkError('')
          setSdkState('ready')
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSdkError(err instanceof Error ? err.message : '카카오맵을 불러오지 못했어')
          setSdkState('error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [retryTick])

  useEffect(() => {
    if (sdkState !== 'ready' || !mapBoxRef.current) return

    const map = new kakao.maps.Map(mapBoxRef.current, {
      center: new kakao.maps.LatLng(initialLat, initialLng),
      level: hasInitial ? 3 : 5,
    })
    mapRef.current = map

    const onDragStart = () => {
      setDragging(true)
      // 손으로 지도를 옮기면 고른 장소 대신 가운데 하트 핀 위치를 쓴다
      setSelected(null)
      setListOpen(false)
    }
    const syncCenter = () => {
      setDragging(false)
      const c = map.getCenter()
      setCenter({ lat: Number(c.getLat().toFixed(6)), lng: Number(c.getLng().toFixed(6)) })
    }

    kakao.maps.event.addListener(map, 'dragstart', onDragStart)
    kakao.maps.event.addListener(map, 'idle', syncCenter)

    // 아래 확인 바·목록·키보드 때문에 지도 칸 크기가 바뀌면 다시 맞추고, 고른 장소는 다시 하트 핀 아래로
    const box = mapBoxRef.current
    const ro =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            map.relayout()
            const sel = selectedRef.current
            if (sel) map.setCenter(new kakao.maps.LatLng(Number(sel.y), Number(sel.x)))
          })
        : null
    ro?.observe(box)

    return () => {
      ro?.disconnect()
      kakao.maps.event.removeListener(map, 'dragstart', onDragStart)
      kakao.maps.event.removeListener(map, 'idle', syncCenter)
      for (const o of overlaysRef.current) o.setMap(null)
      overlaysRef.current = []
      mapRef.current = null
    }
  }, [sdkState, initialLat, initialLng, hasInitial, setSelected])

  const selectItem = useCallback(
    (item: kakao.maps.services.PlacesSearchResultItem) => {
      const map = mapRef.current
      const lat = Number(item.y)
      const lng = Number(item.x)
      if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return
      setSelected(item)
      setListOpen(false)
      map.setLevel(3)
      map.setCenter(new kakao.maps.LatLng(lat, lng))
      inputRef.current?.blur()
    },
    [setSelected],
  )

  // 검색 결과를 지도 위 번호 핀으로 (누르면 그 장소 선택)
  useEffect(() => {
    const map = mapRef.current
    for (const o of overlaysRef.current) o.setMap(null)
    overlaysRef.current = []
    if (!map || results.length === 0) return
    overlaysRef.current = results.map((item, i) => {
      const el = document.createElement('button')
      el.type = 'button'
      el.textContent = String(i + 1)
      el.setAttribute('aria-label', item.place_name)
      const on = selected?.id === item.id
      el.style.cssText = `width:${on ? 36 : 30}px;height:${on ? 36 : 30}px;border-radius:9999px;border:2.5px solid #fff;background:${on ? '#EC4E7D' : '#F48FB1'};color:#fff;font:700 ${on ? 14 : 12}px/1 sans-serif;box-shadow:0 3px 8px rgba(236,78,125,.35);cursor:pointer`
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        selectItem(item)
      })
      return new kakao.maps.CustomOverlay({
        map,
        position: new kakao.maps.LatLng(Number(item.y), Number(item.x)),
        content: el,
        yAnchor: 0.5,
        zIndex: on ? 3 : 2,
        clickable: true,
      })
    })
  }, [results, selected, selectItem])

  const runSearch = useCallback(
    (raw: string) => {
      const keyword = raw.trim()
      const places = placesRef.current
      const map = mapRef.current
      if (!places || !map || !keyword) return
      const reqId = ++reqIdRef.current
      setSearching(true)
      setSearchNotice('')
      setSelected(null)
      places.keywordSearch(keyword, (data, status) => {
        if (reqId !== reqIdRef.current || !mapRef.current) return
        setSearching(false)
        if (status === kakao.maps.services.Status.OK) {
          setResults(data)
          setListOpen(true)
          // 목록이 열려 지도 칸 크기가 바뀐 다음 프레임에 맞춘다
          requestAnimationFrame(() => {
            const m = mapRef.current
            if (!m || reqId !== reqIdRef.current) return
            m.relayout()
            if (data.length === 1) {
              m.setLevel(4)
              m.setCenter(new kakao.maps.LatLng(Number(data[0].y), Number(data[0].x)))
              return
            }
            const bounds = new kakao.maps.LatLngBounds()
            for (const item of data) bounds.extend(new kakao.maps.LatLng(Number(item.y), Number(item.x)))
            // 아래 목록 시트(지도 높이의 55%)에 핀이 가리지 않게 그만큼 아래 여백을 둔다
            const h = mapBoxRef.current?.clientHeight ?? 0
            m.setBounds(bounds, 48, 32, Math.round(h * 0.55) + 24, 32)
          })
        } else {
          setResults([])
          setListOpen(false)
          setSearchNotice(
            status === kakao.maps.services.Status.ZERO_RESULT
              ? `'${keyword}' 검색 결과가 없어. 동네 이름을 같이 넣어봐`
              : '검색하다가 문제가 생겼어. 잠시 후 다시 해봐',
          )
        }
      })
    },
    [setSelected],
  )

  // 이름을 먼저 적고 열었으면 바로 찾아준다 (이미 위치가 있는 기록을 고칠 땐 지도를 그대로 둔다)
  const autoSearched = useRef(false)
  useEffect(() => {
    if (sdkState !== 'ready' || autoSearched.current || !searchable || hasInitial) return
    autoSearched.current = true
    if (initialQuery.trim()) runSearch(initialQuery)
  }, [sdkState, searchable, hasInitial, initialQuery, runSearch])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    // 휴대폰 키보드가 결과 목록을 덮지 않게 닫는다
    inputRef.current?.blur()
    if (sdkState === 'ready') runSearch(query)
  }

  const handleMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeoNotice('이 브라우저에서는 내 위치를 쓸 수 없어')
      return
    }
    setLocating(true)
    setGeoNotice('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        setCenter({ lat, lng })
        setSelected(null)
        const map = mapRef.current
        if (map) {
          map.panTo(new kakao.maps.LatLng(lat, lng))
          if (map.getLevel() > 4) map.setLevel(4)
        }
      },
      (err) => {
        setLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          setGeoNotice('위치 권한이 꺼져 있어. 브라우저 설정에서 허용해줘')
        } else {
          setGeoNotice('지금 위치를 찾지 못했어. 지도를 직접 움직여봐')
        }
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }, [setSelected])

  const handleRetry = () => {
    setSdkState('loading')
    setSdkError('')
    setRetryTick((n) => n + 1)
  }

  const confirm = () => {
    if (selected && onPickPlace) {
      const place = toPickedPlace(selected)
      if (place) {
        onPickPlace(place)
        return
      }
    }
    onPick(center)
  }

  const notice = geoNotice || searchNotice

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={searchable ? '지도에서 장소 찾기' : '지도에서 위치 고르기'}
    >
      <div className="flex h-dvh w-full max-w-[430px] flex-col bg-paper shadow-frame">
        {/* 상단: 닫기 + 검색창 (검색을 안 쓰는 곳에서는 제목) */}
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/95 px-3 py-2 backdrop-blur">
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="squish grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-primary-tint"
          >
            <X size={20} />
          </button>
          {searchable ? (
            <form onSubmit={handleSubmit} className="relative flex flex-1 items-center">
              <Search size={16} className="pointer-events-none absolute left-3.5 text-ink-muted" />
              <input
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="가게 이름이나 동네로 찾기 🔎"
                disabled={sdkState !== 'ready'}
                className="min-h-[42px] w-full rounded-full border border-line bg-paper pr-[4.5rem] pl-10 text-sm font-medium text-ink outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={sdkState !== 'ready' || !query.trim()}
                className="absolute right-1 rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                찾기
              </button>
            </form>
          ) : (
            <>
              <h2 className="flex-1 text-center font-serif text-[20px] text-ink">지도에서 위치 고르기 💗</h2>
              <span className="w-10" />
            </>
          )}
        </header>

        {/* 지도 영역 */}
        <div className="relative min-h-0 flex-1">
          {sdkState === 'missing-key' && (
            <EmptyState
              emoji="🗺️"
              title="카카오맵 키가 아직 없어"
              description="지도에서 위치를 고르려면 VITE_KAKAO_JS_KEY와 사이트 도메인 등록, 카카오맵 사용 설정(ON)이 필요해. 장소 이름과 동네는 직접 적어도 돼"
              action={
                <PrimaryButton type="button" onClick={onClose} className="px-5 py-2.5 text-sm">
                  직접 입력할게
                </PrimaryButton>
              }
            />
          )}

          {sdkState === 'error' && (
            <EmptyState
              emoji="😢"
              title="지도를 불러오지 못했어"
              description={sdkError || 'JavaScript 키와 도메인 등록, 카카오맵 사용 설정을 확인해줘'}
              action={
                <PrimaryButton
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm"
                >
                  <RefreshCw size={15} />
                  다시 시도해볼래
                </PrimaryButton>
              }
            />
          )}

          {(sdkState === 'loading' || sdkState === 'ready') && (
            <>
              <div ref={mapBoxRef} data-allow-map-zoom="true" className="size-full bg-primary-tint/40" />

              {sdkState === 'loading' && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-paper/90 text-ink-sub">
                  <Loader2 size={24} className="animate-spin text-primary" />
                  <p className="text-sm font-medium">지도를 불러오는 중… 💗</p>
                </div>
              )}

              {/* 상단 안내 */}
              {sdkState === 'ready' && !listOpen && (
                <div className="pointer-events-none absolute inset-x-4 top-3 z-10 flex justify-center">
                  <span className="rounded-full bg-ink/80 px-3.5 py-1.5 text-xs font-bold text-white shadow-card backdrop-blur">
                    {searching
                      ? '장소 찾는 중… 🔎'
                      : selected
                        ? '지도를 움직이면 하트 핀 위치로 바뀌어'
                        : searchable
                          ? '위에서 검색하거나, 지도를 움직여 하트 핀을 맞춰봐 💗'
                          : '지도를 움직여서 하트 핀을 맞춰봐 💗'}
                  </span>
                </div>
              )}

              {/* 중앙 고정 하트 핀 (바닥 그림자와 핀 끝이 정확히 50%, 50%에 위치) */}
              {sdkState === 'ready' && (
                <>
                  <span
                    aria-hidden
                    className={`pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/35 transition-all ${
                      dragging ? 'h-1.5 w-4 opacity-50' : 'h-1.5 w-3 opacity-85'
                    }`}
                  />
                  <div
                    aria-hidden
                    className={`pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 transition-transform duration-150 ${
                      dragging ? '-translate-y-[calc(100%+8px)] scale-105' : '-translate-y-full'
                    }`}
                    style={{ filter: 'drop-shadow(0 8px 14px rgba(236, 78, 125, 0.4))' }}
                  >
                    <svg width="48" height="44" viewBox="0 0 48 44" className="block overflow-visible">
                      <path
                        d={PICKER_HEART_PATH}
                        fill="#EC4E7D"
                        stroke="#FFFFFF"
                        strokeWidth="3.5"
                        strokeLinejoin="round"
                      />
                      <text x="24" y="22" textAnchor="middle" dominantBaseline="central" fontSize="14">
                        ✨
                      </text>
                    </svg>
                  </div>
                </>
              )}

              {/* 검색 결과 목록 (지도 아래쪽을 덮는 시트) */}
              {sdkState === 'ready' && listOpen && results.length > 0 && (
                <div className="absolute inset-x-0 bottom-0 z-20 flex max-h-[55%] flex-col rounded-t-3xl border-t border-line bg-surface shadow-frame">
                  <div className="flex shrink-0 items-center justify-between px-4 pt-3 pb-1.5">
                    <p className="text-xs font-bold text-ink-sub">검색 결과 {results.length}곳 · 눌러서 골라줘</p>
                    <button
                      type="button"
                      onClick={() => setListOpen(false)}
                      className="rounded-full px-2 py-1 text-xs font-bold text-ink-muted"
                    >
                      지도 보기
                    </button>
                  </div>
                  <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto pb-safe">
                    {results.map((item, i) => {
                      const catLabel = leafCategory(item)
                      const addr = item.road_address_name || item.address_name
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => selectItem(item)}
                            className="flex min-h-[60px] w-full items-start gap-3 px-4 py-2.5 text-left transition hover:bg-primary-tint/35"
                          >
                            <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-bold text-white">
                              {i + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate font-serif text-[16px] leading-tight text-ink">
                                  {item.place_name}
                                </p>
                                {catLabel && (
                                  <span className="shrink-0 rounded-full bg-lilac-tint px-2 py-0.5 text-[11px] font-bold text-lilac">
                                    {catLabel}
                                  </span>
                                )}
                              </div>
                              {addr && <p className="mt-0.5 truncate text-xs text-ink-sub">{addr}</p>}
                            </div>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {/* 안내 토스트 (위치 권한·검색 결과 없음) */}
              {notice && !listOpen && (
                <div className="absolute inset-x-4 bottom-16 z-20 flex justify-center">
                  <div className="flex items-center gap-2 rounded-full bg-ink/85 px-4 py-2 text-xs font-medium text-white shadow-card">
                    <span>{notice}</span>
                    <button
                      type="button"
                      aria-label="안내 닫기"
                      onClick={() => {
                        setGeoNotice('')
                        setSearchNotice('')
                      }}
                      className="opacity-75 hover:opacity-100"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              )}

              {/* 결과 목록 다시 열기 + 내 위치 버튼 */}
              {sdkState === 'ready' && !listOpen && (
                <div className="absolute right-3.5 bottom-4 z-10 flex gap-2">
                  {results.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setListOpen(true)}
                      className="squish inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink shadow-card"
                    >
                      <List size={16} className="text-primary" />
                      목록 {results.length}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleMyLocation}
                    disabled={locating}
                    aria-label="내 위치로 이동"
                    className="squish inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-xs font-bold text-ink shadow-card disabled:opacity-60"
                  >
                    {locating ? (
                      <Loader2 size={16} className="animate-spin text-primary" />
                    ) : (
                      <LocateFixed size={16} className="text-primary" />
                    )}
                    내 위치
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* 하단 확인 바 */}
        {sdkState === 'ready' && !listOpen && (
          <div className="shrink-0 rounded-t-3xl border-t border-line bg-surface px-4 py-3 pb-safe">
            {selected ? (
              <div className="mb-2.5 flex items-start gap-2.5 rounded-2xl bg-primary-tint/60 px-3 py-2.5">
                <MapPin size={18} className="mt-0.5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-[17px] leading-tight text-ink">{selected.place_name}</p>
                  <p className="mt-0.5 truncate text-xs text-ink-sub">
                    {selected.road_address_name || selected.address_name}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mb-2 text-center text-[11px] font-medium text-ink-muted tabular">
                선택 좌표 {center.lat.toFixed(5)}, {center.lng.toFixed(5)}
              </p>
            )}
            <PrimaryButton type="button" onClick={confirm} className="w-full">
              {selected ? '💗 여기로 할래 (이름·주소도 채울게)' : '💗 이 위치로 할래'}
            </PrimaryButton>
          </div>
        )}
      </div>
    </div>
  )
}
