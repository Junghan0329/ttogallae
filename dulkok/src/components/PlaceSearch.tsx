import { Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { EmptyState, PrimaryButton } from './ui'
import { deriveRegion, hasKakaoKey, loadKakaoMaps, mapKakaoCategory } from '../lib/kakao'
import type { PlaceCategory } from '../types'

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

type SdkState = 'missing-key' | 'loading' | 'ready' | 'error'

function leafCategory(item: kakao.maps.services.PlacesSearchResultItem): string {
  if (item.category_group_name) return item.category_group_name
  if (!item.category_name) return ''
  const parts = item.category_name.split('>').map((s) => s.trim()).filter(Boolean)
  return parts[parts.length - 1] ?? ''
}

export function PlaceSearch({
  initialQuery = '',
  onPick,
  onClose,
}: {
  initialQuery?: string
  onPick: (p: PickedPlace) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const [sdkState, setSdkState] = useState<SdkState>(() => (hasKakaoKey() ? 'loading' : 'missing-key'))
  const [sdkError, setSdkError] = useState<string>('')
  const [retryTick, setRetryTick] = useState(0)

  const [results, setResults] = useState<kakao.maps.services.PlacesSearchResultItem[]>([])
  const [searching, setSearching] = useState(false)
  const [searchedQuery, setSearchedQuery] = useState('')
  const [searchError, setSearchError] = useState('')

  const placesRef = useRef<kakao.maps.services.Places | null>(null)
  const reqIdRef = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  // 오버레이 열릴 때 ESC 닫기 + 배경 스크롤 잠금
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

  // 카카오 SDK 로드
  useEffect(() => {
    if (!hasKakaoKey()) return
    let cancelled = false
    loadKakaoMaps()
      .then((k) => {
        if (cancelled) return
        placesRef.current = new k.maps.services.Places()
        setSdkError('')
        setSdkState('ready')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setSdkError(err instanceof Error ? err.message : '카카오맵을 불러오지 못했어')
        setSdkState('error')
      })
    return () => {
      cancelled = true
    }
  }, [retryTick])

  const runSearch = useCallback((rawKeyword: string) => {
    const keyword = rawKeyword.trim()
    const places = placesRef.current
    if (!places || !keyword) {
      reqIdRef.current += 1
      setResults([])
      setSearchedQuery('')
      setSearchError('')
      setSearching(false)
      return
    }

    const reqId = ++reqIdRef.current
    setSearching(true)
    setSearchError('')

    places.keywordSearch(keyword, (data, status) => {
      if (reqId !== reqIdRef.current) return
      setSearching(false)
      setSearchedQuery(keyword)

      if (status === kakao.maps.services.Status.OK) {
        setResults(data)
      } else if (status === kakao.maps.services.Status.ZERO_RESULT) {
        setResults([])
      } else {
        setResults([])
        setSearchError('검색하다가 문제가 생겼어. 잠시 후 다시 해봐')
      }
    })
  }, [])

  // 입력 디바운스 (~300ms)
  useEffect(() => {
    if (sdkState !== 'ready') return
    const timer = window.setTimeout(() => {
      runSearch(query)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [query, sdkState, runSearch])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (sdkState === 'ready') {
      runSearch(query)
    }
  }

  const handleRetry = () => {
    setSdkState('loading')
    setSdkError('')
    setRetryTick((n) => n + 1)
  }

  const handlePick = (item: kakao.maps.services.PlacesSearchResultItem) => {
    const lat = Number(item.y)
    const lng = Number(item.x)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return

    onPick({
      placeName: item.place_name,
      address: item.road_address_name || item.address_name || '',
      region: deriveRegion(item.address_name, item.road_address_name),
      phone: item.phone?.trim() || undefined,
      lat,
      lng,
      kakaoPlaceId: item.id,
      placeUrl: item.place_url,
      categoryHint: mapKakaoCategory(item.category_group_code, item.category_name),
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-ink/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="카카오 장소 검색"
    >
      <div className="flex h-dvh w-full max-w-[430px] flex-col bg-paper shadow-frame">
        {/* 상단 검색 헤더 */}
        <div className="shrink-0 border-b border-line bg-surface/95 px-3 py-2.5 backdrop-blur">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="검색 닫기"
              className="squish grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-primary-tint"
            >
              <X size={20} />
            </button>

            <form onSubmit={handleSubmit} className="relative flex flex-1 items-center">
              <Search size={16} className="pointer-events-none absolute left-3.5 text-ink-muted" />
              <input
                ref={inputRef}
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="가게 이름이나 동네로 검색해봐 🔎"
                disabled={sdkState === 'missing-key'}
                className="min-h-[42px] w-full rounded-full border border-line bg-paper pr-9 pl-10 text-sm font-medium text-ink outline-none placeholder:text-ink-muted focus:border-primary-soft focus:ring-4 focus:ring-primary-tint disabled:opacity-50"
              />
              {query && (
                <button
                  type="button"
                  aria-label="검색어 지우기"
                  onClick={() => {
                    setQuery('')
                    inputRef.current?.focus()
                  }}
                  className="absolute right-1.5 grid size-8 place-items-center rounded-full text-ink-muted hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </form>
          </div>
        </div>

        {/* 본문 영역 */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {sdkState === 'missing-key' && (
            <EmptyState
              emoji="🗺️"
              title="카카오맵 키가 아직 없어"
              description="장소 검색을 쓰려면 카카오 개발자 콘솔에서 JavaScript 키를 발급받아 VITE_KAKAO_JS_KEY에 넣고, 사이트 도메인 등록과 카카오맵 사용 설정(ON)을 켜줘"
              action={
                <PrimaryButton type="button" onClick={onClose} className="px-5 py-2.5 text-sm">
                  직접 입력할게
                </PrimaryButton>
              }
            />
          )}

          {sdkState === 'loading' && (
            <div className="flex flex-col items-center justify-center gap-2.5 py-20 text-ink-sub">
              <Loader2 size={24} className="animate-spin text-primary" />
              <p className="text-sm font-medium">카카오 장소 검색을 불러오는 중… 💗</p>
            </div>
          )}

          {sdkState === 'error' && (
            <EmptyState
              emoji="😢"
              title="장소 검색을 열지 못했어"
              description={sdkError || '카카오맵 키, 사이트 도메인 등록, 카카오맵 사용 설정(ON)을 확인해줘'}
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

          {sdkState === 'ready' && (
            <>
              {searching && (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-ink-sub">
                  <Loader2 size={16} className="animate-spin text-primary" />
                  <span>장소 찾는 중…</span>
                </div>
              )}

              {!searching && searchError && (
                <EmptyState
                  emoji="⚠️"
                  title="잠깐 문제가 생겼어"
                  description={searchError}
                  action={
                    <PrimaryButton type="button" onClick={() => runSearch(query)} className="px-5 py-2.5 text-sm">
                      다시 검색
                    </PrimaryButton>
                  }
                />
              )}

              {!searching && !searchError && !query.trim() && (
                <EmptyState
                  emoji="🍓"
                  title="어디 다녀왔어?"
                  description="예: 성수 카멜커피, 연남동 파스타, 경주 황리단길"
                />
              )}

              {!searching && !searchError && searchedQuery && results.length === 0 && (
                <EmptyState
                  emoji="🤔"
                  title={`'${searchedQuery}' 검색 결과가 없어`}
                  description="가게 이름에 동네를 같이 적어보거나, 조금 다르게 검색해봐"
                />
              )}

              {!searching && results.length > 0 && (
                <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
                  {results.map((item) => {
                    const catLabel = leafCategory(item)
                    const addr = item.road_address_name || item.address_name
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handlePick(item)}
                          className="squish flex min-h-[64px] w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-primary-tint/35"
                        >
                          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-primary-tint text-primary">
                            <MapPin size={16} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="truncate font-serif text-[17px] leading-tight text-ink">
                                {item.place_name}
                              </p>
                              {catLabel && (
                                <span className="shrink-0 rounded-full bg-lilac-tint px-2 py-0.5 text-[11px] font-bold text-lilac">
                                  {catLabel}
                                </span>
                              )}
                            </div>
                            {addr && <p className="mt-0.5 truncate text-xs text-ink-sub">{addr}</p>}
                            {item.phone && (
                              <p className="mt-0.5 text-[11px] text-ink-muted tabular">{item.phone}</p>
                            )}
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
